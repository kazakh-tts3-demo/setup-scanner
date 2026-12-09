"""Tests for the FastAPI web layer.

Uses the live PostgreSQL instance with a separate test database.
Runs tests synchronously via asyncio.run() for maximum compatibility.
"""

import asyncio
import os
import uuid
from datetime import date
from unittest import TestCase

import httpx

# ---------------------------------------------------------------------------
# Test infrastructure
# ---------------------------------------------------------------------------

TEST_DB_URL = "postgresql+asyncpg://postgres:postgres@localhost:5432/trading_test"


def _run(coro):
    """Run an async coroutine synchronously."""
    return asyncio.get_event_loop().run_until_complete(coro)


async def _setup_db():
    """Create the test database and tables."""
    import asyncpg
    conn = await asyncpg.connect(
        user="postgres", password="postgres", host="localhost", port=5432, database="postgres",
    )
    # Drop if exists and recreate
    await conn.execute("DROP DATABASE IF EXISTS trading_test")
    await conn.execute("CREATE DATABASE trading_test")
    await conn.close()

    from sqlalchemy.ext.asyncio import create_async_engine
    from backend.app.web.models import Base
    engine = create_async_engine(TEST_DB_URL)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await engine.dispose()


async def _clean_tables():
    """Delete all data from all tables."""
    from sqlalchemy.ext.asyncio import create_async_engine
    from backend.app.web.models import Base
    engine = create_async_engine(TEST_DB_URL)
    async with engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            await conn.execute(table.delete())
    await engine.dispose()


async def _make_client():
    """Create an httpx.AsyncClient with the test DB overridden."""
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine, AsyncSession
    from backend.app.web.main import app
    from backend.app.web.deps import get_db

    engine = create_async_engine(TEST_DB_URL)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async def override_get_db():
        async with factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides[get_db] = override_get_db
    client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
    return client, engine, app


async def _register(client, email="test@example.com", password="testpassword123"):
    r = await client.post("/api/auth/register", json={"email": email, "password": password})
    assert r.status_code == 201, f"Register failed: {r.text}"
    return r.json()["access_token"]


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


SAMPLE_CSV = "symbol,date,open,high,low,close,volume\nAAPL,2024-01-02,180.00,181.00,179.00,180.50,1000000\nAAPL,2024-01-03,180.50,182.00,180.00,181.50,1200000\nMSFT,2024-01-02,370.00,372.00,369.00,371.00,900000\n"


# Create the test DB once
_run(_setup_db())


class WebTestCase(TestCase):
    """Base test case that provides a fresh client and clean DB for each test."""

    def setUp(self):
        _run(_clean_tables())
        self._client, self._engine, self._app = _run(_make_client())

    def tearDown(self):
        _run(self._client.aclose())
        _run(self._engine.dispose())
        from backend.app.web.main import app
        app.dependency_overrides.clear()


# ===========================================================================
# AUTH TESTS
# ===========================================================================

class TestAuth(WebTestCase):

    def test_register_returns_token(self):
        async def run():
            r = await self._client.post("/api/auth/register", json={
                "email": "new@example.com", "password": "securepass1"
            })
            self.assertEqual(r.status_code, 201)
            data = r.json()
            self.assertIn("access_token", data)
            self.assertEqual(data["token_type"], "bearer")
        _run(run())

    def test_duplicate_email_returns_409(self):
        async def run():
            await _register(self._client, "dup@example.com")
            r = await self._client.post("/api/auth/register", json={
                "email": "dup@example.com", "password": "securepass1"
            })
            self.assertEqual(r.status_code, 409)
        _run(run())

    def test_login_success(self):
        async def run():
            await _register(self._client, "login@example.com", "mypassword1")
            r = await self._client.post("/api/auth/login", json={
                "email": "login@example.com", "password": "mypassword1"
            })
            self.assertEqual(r.status_code, 200)
            self.assertIn("access_token", r.json())
        _run(run())

    def test_login_wrong_password(self):
        async def run():
            await _register(self._client, "wrong@example.com", "correctpass1")
            r = await self._client.post("/api/auth/login", json={
                "email": "wrong@example.com", "password": "badpassword1"
            })
            self.assertEqual(r.status_code, 401)
        _run(run())

    def test_me_with_valid_token(self):
        async def run():
            token = await _register(self._client, "me@example.com")
            r = await self._client.get("/api/auth/me", headers=_auth(token))
            self.assertEqual(r.status_code, 200)
            data = r.json()
            self.assertEqual(data["email"], "me@example.com")
            self.assertEqual(data["account_size"], 100000.0)
            self.assertEqual(data["risk_percent"], 1.0)
        _run(run())

    def test_me_without_token(self):
        async def run():
            r = await self._client.get("/api/auth/me")
            self.assertEqual(r.status_code, 401)
        _run(run())

    def test_me_with_invalid_token(self):
        async def run():
            r = await self._client.get("/api/auth/me", headers=_auth("bad.jwt.here"))
            self.assertEqual(r.status_code, 401)
        _run(run())

    def test_update_settings(self):
        async def run():
            token = await _register(self._client, "settings@example.com")
            r = await self._client.put("/api/auth/settings",
                json={"account_size": 50000, "risk_percent": 2.0},
                headers=_auth(token))
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["account_size"], 50000)
            self.assertEqual(r.json()["risk_percent"], 2.0)
        _run(run())

    def test_change_password(self):
        async def run():
            token = await _register(self._client, "pwc@example.com", "oldpass12345")
            r = await self._client.put("/api/auth/password",
                json={"current_password": "oldpass12345", "new_password": "newpass12345"},
                headers=_auth(token))
            self.assertEqual(r.status_code, 204)
            # Login with new password
            r = await self._client.post("/api/auth/login", json={
                "email": "pwc@example.com", "password": "newpass12345"
            })
            self.assertEqual(r.status_code, 200)
        _run(run())

    def test_change_password_wrong_current(self):
        async def run():
            token = await _register(self._client, "pwf@example.com", "rightpass12")
            r = await self._client.put("/api/auth/password",
                json={"current_password": "wrongpass12", "new_password": "newpass12345"},
                headers=_auth(token))
            self.assertEqual(r.status_code, 401)
        _run(run())

    def test_short_password_rejected(self):
        async def run():
            r = await self._client.post("/api/auth/register", json={
                "email": "short@example.com", "password": "abc"
            })
            self.assertEqual(r.status_code, 422)
        _run(run())


# ===========================================================================
# DATA IMPORT TESTS
# ===========================================================================

class TestDataImport(WebTestCase):

    def test_csv_upload(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.post("/api/data/import-csv",
                files={"file": ("bars.csv", SAMPLE_CSV.encode(), "text/csv")},
                headers=_auth(token))
            self.assertEqual(r.status_code, 200)
            data = r.json()
            self.assertEqual(data["symbols_count"], 2)
            self.assertEqual(data["bars_inserted"], 3)
            self.assertEqual(data["bars_updated"], 0)
        _run(run())

    def test_csv_upsert(self):
        async def run():
            token = await _register(self._client)
            await self._client.post("/api/data/import-csv",
                files={"file": ("bars.csv", SAMPLE_CSV.encode(), "text/csv")},
                headers=_auth(token))
            r = await self._client.post("/api/data/import-csv",
                files={"file": ("bars.csv", SAMPLE_CSV.encode(), "text/csv")},
                headers=_auth(token))
            data = r.json()
            self.assertEqual(data["bars_inserted"], 0)
            self.assertEqual(data["bars_updated"], 3)
        _run(run())

    def test_list_symbols(self):
        async def run():
            token = await _register(self._client)
            await self._client.post("/api/data/import-csv",
                files={"file": ("bars.csv", SAMPLE_CSV.encode(), "text/csv")},
                headers=_auth(token))
            r = await self._client.get("/api/data/symbols", headers=_auth(token))
            self.assertEqual(r.status_code, 200)
            self.assertIn("AAPL", r.json())
            self.assertIn("MSFT", r.json())
        _run(run())

    def test_delete_bars(self):
        async def run():
            token = await _register(self._client)
            await self._client.post("/api/data/import-csv",
                files={"file": ("bars.csv", SAMPLE_CSV.encode(), "text/csv")},
                headers=_auth(token))
            r = await self._client.delete("/api/data/bars/AAPL", headers=_auth(token))
            self.assertEqual(r.status_code, 204)
            r = await self._client.get("/api/data/symbols", headers=_auth(token))
            self.assertNotIn("AAPL", r.json())
            self.assertIn("MSFT", r.json())
        _run(run())

    def test_delete_nonexistent_returns_404(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.delete("/api/data/bars/ZZZZ", headers=_auth(token))
            self.assertEqual(r.status_code, 404)
        _run(run())

    def test_malformed_csv_returns_400(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.post("/api/data/import-csv",
                files={"file": ("bad.csv", b"not,valid\n1,2\n", "text/csv")},
                headers=_auth(token))
            self.assertEqual(r.status_code, 400)
        _run(run())

    def test_import_requires_auth(self):
        async def run():
            r = await self._client.post("/api/data/import-csv",
                files={"file": ("bars.csv", SAMPLE_CSV.encode(), "text/csv")})
            self.assertEqual(r.status_code, 401)
        _run(run())


# ===========================================================================
# SCREENER TESTS
# ===========================================================================

class TestScreener(WebTestCase):

    def test_list_setups_empty(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.get("/api/screener/setups", headers=_auth(token))
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json(), [])
        _run(run())

    def test_get_setup_not_found(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.get(f"/api/screener/setups/{uuid.uuid4()}", headers=_auth(token))
            self.assertEqual(r.status_code, 404)
        _run(run())

    def test_requires_auth(self):
        async def run():
            r = await self._client.get("/api/screener/setups")
            self.assertEqual(r.status_code, 401)
        _run(run())


# ===========================================================================
# CHART TESTS
# ===========================================================================

class TestChart(WebTestCase):

    def test_get_bars_after_import(self):
        async def run():
            token = await _register(self._client)
            await self._client.post("/api/data/import-csv",
                files={"file": ("bars.csv", SAMPLE_CSV.encode(), "text/csv")},
                headers=_auth(token))
            r = await self._client.get("/api/chart/AAPL/bars", headers=_auth(token))
            self.assertEqual(r.status_code, 200)
            bars = r.json()
            self.assertEqual(len(bars), 2)
            self.assertEqual(bars[0]["session"], "2024-01-02")
        _run(run())

    def test_no_data_returns_404(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.get("/api/chart/ZZZZ/bars", headers=_auth(token))
            self.assertEqual(r.status_code, 404)
        _run(run())


# ===========================================================================
# JOURNAL TESTS
# ===========================================================================

class TestJournal(WebTestCase):

    def test_create_open_trade(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.post("/api/journal/trades", json={
                "symbol": "AAPL", "direction": "long",
                "entry_price": 180.0, "stop_price": 170.0, "size": 100,
            }, headers=_auth(token))
            self.assertEqual(r.status_code, 201)
            self.assertEqual(r.json()["status"], "open")
            self.assertIsNone(r.json()["pnl"])
        _run(run())

    def test_closed_trade_computes_pnl(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.post("/api/journal/trades", json={
                "symbol": "AAPL", "direction": "long",
                "entry_price": 180.0, "stop_price": 170.0, "size": 100,
                "exit_price": 190.0, "fees": 10.0,
            }, headers=_auth(token))
            data = r.json()
            self.assertEqual(data["status"], "closed")
            # PnL = (190 - 180) * 100 - 10 = 990
            self.assertAlmostEqual(data["pnl"], 990.0)
            # Net R = 990 / (10 * 100) = 0.99
            self.assertAlmostEqual(data["net_r"], 0.99)
        _run(run())

    def test_update_to_close(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.post("/api/journal/trades", json={
                "symbol": "MSFT", "direction": "long",
                "entry_price": 400.0, "stop_price": 390.0, "size": 50,
            }, headers=_auth(token))
            tid = r.json()["id"]
            r = await self._client.put(f"/api/journal/trades/{tid}",
                json={"exit_price": 420.0}, headers=_auth(token))
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["status"], "closed")
            self.assertAlmostEqual(r.json()["pnl"], (420 - 400) * 50)
        _run(run())

    def test_delete_trade(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.post("/api/journal/trades", json={
                "symbol": "TSLA", "direction": "long",
                "entry_price": 300.0, "stop_price": 280.0, "size": 10,
            }, headers=_auth(token))
            tid = r.json()["id"]
            r = await self._client.delete(f"/api/journal/trades/{tid}", headers=_auth(token))
            self.assertEqual(r.status_code, 204)
            r = await self._client.get("/api/journal/trades", headers=_auth(token))
            self.assertEqual(len(r.json()), 0)
        _run(run())

    def test_delete_nonexistent(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.delete(f"/api/journal/trades/{uuid.uuid4()}", headers=_auth(token))
            self.assertEqual(r.status_code, 404)
        _run(run())

    def test_user_isolation(self):
        async def run():
            token_a = await _register(self._client, "a@test.com")
            token_b = await _register(self._client, "b@test.com")
            await self._client.post("/api/journal/trades", json={
                "symbol": "AAPL", "direction": "long",
                "entry_price": 180.0, "stop_price": 170.0, "size": 100,
            }, headers=_auth(token_a))
            # B sees nothing
            r = await self._client.get("/api/journal/trades", headers=_auth(token_b))
            self.assertEqual(len(r.json()), 0)
            # A sees 1
            r = await self._client.get("/api/journal/trades", headers=_auth(token_a))
            self.assertEqual(len(r.json()), 1)
        _run(run())

    def test_stats_empty(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.get("/api/journal/stats", headers=_auth(token))
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["total_trades"], 0)
        _run(run())

    def test_stats_with_trades(self):
        async def run():
            token = await _register(self._client)
            await self._client.post("/api/journal/trades", json={
                "symbol": "AAPL", "direction": "long",
                "entry_price": 100.0, "stop_price": 90.0, "size": 10,
                "exit_price": 120.0, "fees": 0,
            }, headers=_auth(token))
            await self._client.post("/api/journal/trades", json={
                "symbol": "MSFT", "direction": "long",
                "entry_price": 100.0, "stop_price": 90.0, "size": 10,
                "exit_price": 90.0, "fees": 0,
            }, headers=_auth(token))
            r = await self._client.get("/api/journal/stats", headers=_auth(token))
            data = r.json()
            self.assertEqual(data["closed_trades"], 2)
            self.assertAlmostEqual(data["win_rate"], 0.5)
            # +2000 win, -1000 loss = +1000
            # Win: (120-100)*10=200, Loss: (90-100)*10=-100, Total=100
            self.assertAlmostEqual(data["total_pnl"], 100.0)
        _run(run())


# ===========================================================================
# WATCHLIST TESTS
# ===========================================================================

class TestWatchlist(WebTestCase):

    def test_crud_cycle(self):
        async def run():
            token = await _register(self._client)
            # Create
            r = await self._client.post("/api/watchlists", json={
                "name": "Tech", "symbols": ["AAPL", "msft"]
            }, headers=_auth(token))
            self.assertEqual(r.status_code, 201)
            wl_id = r.json()["id"]
            self.assertIn("MSFT", r.json()["symbols"])
            # List
            r = await self._client.get("/api/watchlists", headers=_auth(token))
            self.assertEqual(len(r.json()), 1)
            # Update
            r = await self._client.put(f"/api/watchlists/{wl_id}", json={
                "name": "Big Tech"
            }, headers=_auth(token))
            self.assertEqual(r.json()["name"], "Big Tech")
            # Delete
            r = await self._client.delete(f"/api/watchlists/{wl_id}", headers=_auth(token))
            self.assertEqual(r.status_code, 204)
            r = await self._client.get("/api/watchlists", headers=_auth(token))
            self.assertEqual(len(r.json()), 0)
        _run(run())

    def test_user_isolation(self):
        async def run():
            token_a = await _register(self._client, "wla@test.com")
            token_b = await _register(self._client, "wlb@test.com")
            r = await self._client.post("/api/watchlists", json={
                "name": "Private", "symbols": ["SPY"]
            }, headers=_auth(token_a))
            wl_id = r.json()["id"]
            r = await self._client.get("/api/watchlists", headers=_auth(token_b))
            self.assertEqual(len(r.json()), 0)
            r = await self._client.delete(f"/api/watchlists/{wl_id}", headers=_auth(token_b))
            self.assertEqual(r.status_code, 404)
        _run(run())


# ===========================================================================
# ALERTS TESTS
# ===========================================================================

class TestAlerts(WebTestCase):

    def test_get_default_config(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.get("/api/alerts/config", headers=_auth(token))
            self.assertEqual(r.status_code, 200)
            data = r.json()
            self.assertEqual(data["minimum_grade"], "B")
            self.assertTrue(data["enabled"])
        _run(run())

    def test_update_config(self):
        async def run():
            token = await _register(self._client)
            await self._client.get("/api/alerts/config", headers=_auth(token))
            r = await self._client.put("/api/alerts/config", json={
                "telegram_chat_id": "123456", "minimum_grade": "A", "enabled": False,
            }, headers=_auth(token))
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["telegram_chat_id"], "123456")
            self.assertEqual(r.json()["minimum_grade"], "A")
            self.assertFalse(r.json()["enabled"])
        _run(run())


# ===========================================================================
# DASHBOARD TESTS
# ===========================================================================

class TestDashboard(WebTestCase):

    def test_summary(self):
        async def run():
            token = await _register(self._client)
            r = await self._client.get("/api/dashboard/summary", headers=_auth(token))
            self.assertEqual(r.status_code, 200)
            data = r.json()
            self.assertIn("total_setups", data)
            self.assertIn("open_trades", data)
            self.assertIn("symbols_count", data)
        _run(run())


# ===========================================================================
# HEALTH CHECK
# ===========================================================================

class TestHealth(WebTestCase):

    def test_health_no_auth(self):
        async def run():
            r = await self._client.get("/api/health")
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["status"], "ok")
        _run(run())
