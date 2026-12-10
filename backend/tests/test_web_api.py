"""Integration tests for the web API."""

import io
import uuid
from datetime import date, datetime, timezone

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.web.models import DailyBar, JournalEntry, SetupRecord, Watchlist, User
from app.web.auth import create_access_token

pytestmark = pytest.mark.asyncio


# ── Auth ──

async def test_register(client: AsyncClient):
    resp = await client.post("/api/auth/register", json={
        "email": "new@example.com",
        "password": "strongpass1",
    })
    assert resp.status_code == 201
    assert "access_token" in resp.json()


async def test_register_duplicate(client: AsyncClient):
    await client.post("/api/auth/register", json={
        "email": "dup@example.com", "password": "strongpass1",
    })
    resp = await client.post("/api/auth/register", json={
        "email": "dup@example.com", "password": "strongpass1",
    })
    assert resp.status_code == 409


async def test_login_success(client: AsyncClient):
    resp = await client.post("/api/auth/login", json={
        "email": "test@example.com",
        "password": "testpass123",
    })
    assert resp.status_code == 200
    assert "access_token" in resp.json()


async def test_login_wrong_password(client: AsyncClient):
    resp = await client.post("/api/auth/login", json={
        "email": "test@example.com",
        "password": "wrongpass",
    })
    assert resp.status_code == 401


async def test_me(client: AsyncClient):
    resp = await client.get("/api/auth/me")
    assert resp.status_code == 200
    assert resp.json()["email"] == "test@example.com"


async def test_refresh(client: AsyncClient):
    resp = await client.post("/api/auth/refresh")
    assert resp.status_code == 200
    assert "access_token" in resp.json()


# ── Journal ──

async def test_journal_crud(client: AsyncClient, test_user: User):
    # Create
    resp = await client.post("/api/journal/trades", json={
        "symbol": "AAPL",
        "direction": "long",
        "entry_price": 170.0,
        "stop_price": 165.0,
        "size": 100,
    })
    assert resp.status_code == 201
    trade = resp.json()
    trade_id = trade["id"]
    assert trade["symbol"] == "AAPL"
    assert trade["status"] == "open"

    # List
    resp = await client.get("/api/journal/trades")
    assert resp.status_code == 200
    trades = resp.json()
    assert any(t["id"] == trade_id for t in trades)

    # Update (close the trade)
    resp = await client.put(f"/api/journal/trades/{trade_id}", json={
        "exit_price": 180.0,
        "status": "closed",
    })
    assert resp.status_code == 200
    assert resp.json()["status"] == "closed"
    assert resp.json()["pnl"] is not None

    # Delete
    resp = await client.delete(f"/api/journal/trades/{trade_id}")
    assert resp.status_code == 204


async def test_journal_stats(client: AsyncClient):
    resp = await client.get("/api/journal/stats")
    assert resp.status_code == 200
    stats = resp.json()
    assert "total_trades" in stats


async def test_journal_advanced_stats(client: AsyncClient):
    resp = await client.get("/api/journal/stats/advanced")
    assert resp.status_code == 200


# ── Screener ──

async def test_list_setups_empty(client: AsyncClient):
    resp = await client.get("/api/screener/setups")
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)


async def test_list_setups_filter(client: AsyncClient, db_session: AsyncSession):
    setup = SetupRecord(
        symbol="AAPL", direction="long", status="triggered",
        spring_type=3, grade="A+", alert_eligible=True,
        range_low=165.0, range_high=178.0, entry=170.0, stop=163.0,
        tp1=182.0, tp2=190.0, rule_version="1.0",
        detected_session=date.today(),
    )
    db_session.add(setup)
    await db_session.flush()

    resp = await client.get("/api/screener/setups?status=triggered")
    assert resp.status_code == 200
    assert len(resp.json()) >= 1


# ── Watchlist ──

async def test_watchlist_crud(client: AsyncClient):
    # Create
    resp = await client.post("/api/watchlists", json={
        "name": "Test List",
        "symbols": ["AAPL", "MSFT"],
    })
    assert resp.status_code == 201
    wl = resp.json()
    wl_id = wl["id"]

    # List
    resp = await client.get("/api/watchlists")
    assert resp.status_code == 200
    assert any(w["id"] == wl_id for w in resp.json())

    # Delete
    resp = await client.delete(f"/api/watchlists/{wl_id}")
    assert resp.status_code == 204


# ── Data import ──

@pytest.mark.skipif(True, reason="CSV import uses PostgreSQL-specific ON CONFLICT RETURNING xmax")
async def test_csv_import(client: AsyncClient):
    csv_content = "symbol,date,open,high,low,close,volume\nTEST,2024-01-02,100,105,99,103,1000000\nTEST,2024-01-03,103,108,102,107,1200000\n"
    files = {"file": ("test.csv", io.BytesIO(csv_content.encode()), "text/csv")}
    resp = await client.post("/api/data/import-csv", files=files)
    assert resp.status_code == 200
    result = resp.json()
    assert result["symbols_count"] >= 1
    assert result["bars_inserted"] >= 2


async def test_symbols_list(client: AsyncClient):
    resp = await client.get("/api/data/symbols")
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)


# ── Export ──

async def test_export_setups(client: AsyncClient):
    resp = await client.get("/api/export/setups?fmt=csv")
    assert resp.status_code == 200


# ── Health ──

async def test_health(client: AsyncClient):
    resp = await client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


# ── Dashboard ──

async def test_dashboard_summary(client: AsyncClient):
    resp = await client.get("/api/dashboard/summary")
    assert resp.status_code == 200


# ── Price Alerts ──

async def test_price_alerts_crud(client: AsyncClient):
    resp = await client.post("/api/price-alerts", json={
        "symbol": "AAPL",
        "target_price": 200.0,
        "condition": "above",
    })
    assert resp.status_code == 201
    alert_id = resp.json()["id"]

    resp = await client.get("/api/price-alerts")
    assert resp.status_code == 200
    assert any(a["id"] == alert_id for a in resp.json())

    resp = await client.delete(f"/api/price-alerts/{alert_id}")
    assert resp.status_code == 204
