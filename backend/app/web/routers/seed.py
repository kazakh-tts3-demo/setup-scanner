"""Seed endpoint: populates the database with realistic demo data."""

from __future__ import annotations

import random
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import (
    AuditLog,
    ChartAnnotation,
    DailyBar,
    JournalEntry,
    PriceAlert,
    ReferenceMapping,
    SetupRecord,
    User,
    Watchlist,
)

router = APIRouter(prefix="/api/seed", tags=["seed"])


def _generate_bars(symbol: str, start: date, days: int, base_price: float) -> list[dict]:
    bars = []
    price = base_price
    for i in range(days):
        d = start + timedelta(days=i)
        if d.weekday() >= 5:
            continue
        change_pct = random.gauss(0.0005, 0.02)
        open_price = price
        close_price = price * (1 + change_pct)
        high_price = max(open_price, close_price) * (1 + abs(random.gauss(0, 0.008)))
        low_price = min(open_price, close_price) * (1 - abs(random.gauss(0, 0.008)))
        volume = random.randint(500_000, 50_000_000)
        bars.append({
            "symbol": symbol,
            "session": d,
            "open": round(open_price, 2),
            "high": round(high_price, 2),
            "low": round(low_price, 2),
            "close": round(close_price, 2),
            "volume": float(volume),
        })
        price = close_price
    return bars


@router.post("/demo-data")
async def load_demo_data(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    now = datetime.now(timezone.utc)
    today = date.today()

    # ── 1. Daily Bars ──
    symbols_config = [
        ("AAPL", 170.0), ("MSFT", 380.0), ("GOOG", 140.0), ("AMZN", 180.0),
        ("TSLA", 240.0), ("NVDA", 480.0), ("META", 500.0), ("JPM", 190.0),
        ("SPY", 480.0), ("QQQ", 410.0),
    ]
    start_date = today - timedelta(days=365)
    all_bars: list[dict] = []
    for symbol, base in symbols_config:
        all_bars.extend(_generate_bars(symbol, start_date, 365, base))
    for b in all_bars:
        db.add(DailyBar(**b))

    # ── 2. Setup Records ──
    setups_data = [
        {"symbol": "AAPL", "direction": "long", "status": "triggered", "grade": "A+", "spring_type": 3,
         "range_low": 165.0, "range_high": 178.0, "spring_low": 163.5, "entry": 170.0, "stop": 163.0,
         "tp1": 182.0, "tp2": 190.0, "trigger_date": today - timedelta(days=5), "alert_eligible": True},
        {"symbol": "MSFT", "direction": "long", "status": "triggered", "grade": "A", "spring_type": 2,
         "range_low": 370.0, "range_high": 395.0, "spring_low": 367.0, "entry": 378.0, "stop": 366.0,
         "tp1": 400.0, "tp2": 415.0, "trigger_date": today - timedelta(days=3), "alert_eligible": True},
        {"symbol": "GOOG", "direction": "long", "status": "forming", "grade": "B", "spring_type": 2,
         "range_low": 132.0, "range_high": 148.0, "spring_low": 130.5, "entry": None, "stop": None,
         "tp1": None, "tp2": None, "trigger_date": None, "alert_eligible": False},
        {"symbol": "TSLA", "direction": "short", "status": "triggered", "grade": "A", "spring_type": 3,
         "range_low": 220.0, "range_high": 260.0, "spring_high": 265.0, "entry": 255.0, "stop": 267.0,
         "tp1": 230.0, "tp2": 215.0, "trigger_date": today - timedelta(days=7), "alert_eligible": True},
        {"symbol": "AMZN", "direction": "long", "status": "invalidated", "grade": None, "spring_type": 1,
         "range_low": 170.0, "range_high": 188.0, "spring_low": 168.0, "entry": 175.0, "stop": 167.0,
         "tp1": 190.0, "tp2": 200.0, "trigger_date": today - timedelta(days=20), "alert_eligible": False},
        {"symbol": "NVDA", "direction": "long", "status": "triggered", "grade": "A+", "spring_type": 3,
         "range_low": 460.0, "range_high": 500.0, "spring_low": 455.0, "entry": 475.0, "stop": 453.0,
         "tp1": 510.0, "tp2": 540.0, "trigger_date": today - timedelta(days=2), "alert_eligible": True},
        {"symbol": "META", "direction": "long", "status": "forming", "grade": None, "spring_type": None,
         "range_low": 480.0, "range_high": 520.0, "spring_low": None, "entry": None, "stop": None,
         "tp1": None, "tp2": None, "trigger_date": None, "alert_eligible": False},
        {"symbol": "JPM", "direction": "short", "status": "triggered", "grade": "B", "spring_type": 2,
         "range_low": 180.0, "range_high": 200.0, "spring_high": 203.0, "entry": 198.0, "stop": 204.0,
         "tp1": 185.0, "tp2": 175.0, "trigger_date": today - timedelta(days=10), "alert_eligible": True},
    ]

    setup_records: list[SetupRecord] = []
    for s in setups_data:
        events = [
            {"kind": "selling_climax", "date": (today - timedelta(days=60)).isoformat(), "price": s["range_low"]},
            {"kind": "automatic_rally", "date": (today - timedelta(days=55)).isoformat(), "price": s["range_high"]},
            {"kind": "secondary_test", "date": (today - timedelta(days=40)).isoformat(), "price": s["range_low"] * 1.01},
            {"kind": "range_confirmed", "date": (today - timedelta(days=30)).isoformat(), "price": None},
        ]
        if s["spring_type"]:
            events.append({"kind": "spring", "date": (today - timedelta(days=15)).isoformat(), "price": s.get("spring_low") or s.get("spring_high")})
        if s["status"] == "triggered":
            events.append({"kind": "sign_of_strength", "date": (today - timedelta(days=10)).isoformat(), "price": s.get("entry")})
            events.append({"kind": "trigger", "date": s["trigger_date"].isoformat(), "price": s.get("entry")})

        checks = None
        if s["grade"]:
            checks = [
                {"name": "structure", "passed": True, "mandatory": True, "value": None},
                {"name": "spring_quality", "passed": s["spring_type"] == 3, "mandatory": True, "value": None},
                {"name": "volume_confirmation", "passed": True, "mandatory": False, "value": 1.8},
                {"name": "reward_to_risk", "passed": True, "mandatory": True, "value": 2.5},
                {"name": "trend_alignment", "passed": s["grade"] == "A+", "mandatory": False, "value": None},
                {"name": "relative_strength", "passed": True, "mandatory": False, "value": 1.05},
                {"name": "sector_strength", "passed": s["grade"] != "B", "mandatory": False, "value": None},
                {"name": "clean_base", "passed": True, "mandatory": False, "value": None},
            ]

        record = SetupRecord(
            symbol=s["symbol"],
            direction=s["direction"],
            status=s["status"],
            spring_type=s["spring_type"],
            grade=s["grade"],
            alert_eligible=s["alert_eligible"],
            range_low=s["range_low"],
            range_high=s["range_high"],
            spring_low=s.get("spring_low"),
            spring_high=s.get("spring_high"),
            entry=s["entry"],
            stop=s["stop"],
            tp1=s["tp1"],
            tp2=s["tp2"],
            trigger_date=s["trigger_date"],
            rule_version="1.0",
            events=events,
            checks=checks,
            detected_session=today - timedelta(days=15),
        )
        db.add(record)
        setup_records.append(record)

    await db.flush()

    # ── 3. Journal Trades ──
    trades_data = [
        {"symbol": "AAPL", "direction": "long", "entry_price": 170.0, "exit_price": 182.5, "stop_price": 163.0, "size": 50, "status": "closed",
         "pnl": 625.0, "net_r": 1.79, "notes": "Clean A+ spring setup. Exited at TP1.", "tags": ["wyckoff", "spring", "A+"],
         "opened_days_ago": 30, "closed_days_ago": 15},
        {"symbol": "MSFT", "direction": "long", "entry_price": 378.0, "exit_price": 400.0, "stop_price": 366.0, "size": 25, "status": "closed",
         "pnl": 550.0, "net_r": 1.83, "notes": "Hit TP1 on strong volume breakout.", "tags": ["wyckoff", "A"],
         "opened_days_ago": 25, "closed_days_ago": 10},
        {"symbol": "TSLA", "direction": "short", "entry_price": 255.0, "exit_price": 267.0, "stop_price": 267.0, "size": 30, "status": "closed",
         "pnl": -360.0, "net_r": -1.0, "notes": "Stopped out. Distribution pattern failed.", "tags": ["wyckoff", "short", "loss"],
         "opened_days_ago": 20, "closed_days_ago": 12},
        {"symbol": "NVDA", "direction": "long", "entry_price": 475.0, "exit_price": None, "stop_price": 453.0, "size": 15, "status": "open",
         "pnl": None, "net_r": None, "notes": "Strong A+ setup. Watching for TP1 at 510.", "tags": ["wyckoff", "A+", "open"],
         "opened_days_ago": 2, "closed_days_ago": None},
        {"symbol": "GOOG", "direction": "long", "entry_price": 138.0, "exit_price": 148.0, "stop_price": 132.0, "size": 100, "status": "closed",
         "pnl": 1000.0, "net_r": 1.67, "notes": "Nice move from spring low to range high.", "tags": ["wyckoff", "B"],
         "opened_days_ago": 45, "closed_days_ago": 25},
        {"symbol": "AMZN", "direction": "long", "entry_price": 175.0, "exit_price": 167.0, "stop_price": 167.0, "size": 40, "status": "closed",
         "pnl": -320.0, "net_r": -1.0, "notes": "Setup invalidated, stopped at support break.", "tags": ["loss"],
         "opened_days_ago": 50, "closed_days_ago": 35},
        {"symbol": "JPM", "direction": "short", "entry_price": 198.0, "exit_price": 185.0, "stop_price": 204.0, "size": 35, "status": "closed",
         "pnl": 455.0, "net_r": 2.17, "notes": "Distribution setup played out perfectly.", "tags": ["wyckoff", "short", "win"],
         "opened_days_ago": 40, "closed_days_ago": 20},
        {"symbol": "META", "direction": "long", "entry_price": 490.0, "exit_price": 515.0, "stop_price": 475.0, "size": 20, "status": "closed",
         "pnl": 500.0, "net_r": 1.67, "notes": "Breakout from accumulation range.", "tags": ["wyckoff", "A"],
         "opened_days_ago": 60, "closed_days_ago": 40},
        {"symbol": "AAPL", "direction": "long", "entry_price": 172.0, "exit_price": None, "stop_price": 165.0, "size": 60, "status": "open",
         "pnl": None, "net_r": None, "notes": "Second entry after retest of breakout.", "tags": ["wyckoff", "reentry"],
         "opened_days_ago": 5, "closed_days_ago": None},
        {"symbol": "SPY", "direction": "long", "entry_price": 475.0, "exit_price": 490.0, "stop_price": 468.0, "size": 50, "status": "closed",
         "pnl": 750.0, "net_r": 2.14, "notes": "Index spring, broad market confirmation.", "tags": ["index", "spring"],
         "opened_days_ago": 35, "closed_days_ago": 18},
    ]

    for t in trades_data:
        opened_at = now - timedelta(days=t["opened_days_ago"])
        closed_at = (now - timedelta(days=t["closed_days_ago"])) if t["closed_days_ago"] else None
        linked_setup = None
        for sr in setup_records:
            if sr.symbol == t["symbol"] and sr.direction == t["direction"]:
                linked_setup = sr.id
                break

        db.add(JournalEntry(
            user_id=user.id,
            setup_id=linked_setup,
            symbol=t["symbol"],
            direction=t["direction"],
            entry_price=t["entry_price"],
            exit_price=t["exit_price"],
            stop_price=t["stop_price"],
            size=t["size"],
            fees=5.0,
            status=t["status"],
            pnl=t["pnl"],
            net_r=t["net_r"],
            notes=t["notes"],
            tags=t["tags"],
            opened_at=opened_at,
            closed_at=closed_at,
        ))

    # ── 4. Watchlists ──
    for wl in [
        {"name": "Tech Leaders", "symbols": ["AAPL", "MSFT", "GOOG", "AMZN", "NVDA", "META"]},
        {"name": "Financials", "symbols": ["JPM", "BAC", "GS", "MS", "WFC"]},
        {"name": "Index ETFs", "symbols": ["SPY", "QQQ", "IWM", "DIA"]},
        {"name": "High Conviction", "symbols": ["AAPL", "NVDA", "MSFT"]},
    ]:
        db.add(Watchlist(user_id=user.id, name=wl["name"], symbols=wl["symbols"]))

    # ── 5. Reference Mappings ──
    for r in [
        {"symbol": "AAPL", "benchmark": "SPY", "sector": "Technology"},
        {"symbol": "MSFT", "benchmark": "SPY", "sector": "Technology"},
        {"symbol": "GOOG", "benchmark": "SPY", "sector": "Technology"},
        {"symbol": "AMZN", "benchmark": "SPY", "sector": "Consumer Discretionary"},
        {"symbol": "TSLA", "benchmark": "SPY", "sector": "Consumer Discretionary"},
        {"symbol": "NVDA", "benchmark": "SPY", "sector": "Technology"},
        {"symbol": "META", "benchmark": "SPY", "sector": "Technology"},
        {"symbol": "JPM", "benchmark": "SPY", "sector": "Financials"},
        {"symbol": "SPY", "benchmark": "SPY", "sector": "Index"},
        {"symbol": "QQQ", "benchmark": "SPY", "sector": "Index"},
    ]:
        db.add(ReferenceMapping(**r))

    # ── 6. Price Alerts ──
    alerts_count = 0
    for a in [
        {"symbol": "AAPL", "target_price": 185.0, "condition": "above"},
        {"symbol": "AAPL", "target_price": 160.0, "condition": "below"},
        {"symbol": "NVDA", "target_price": 510.0, "condition": "above"},
        {"symbol": "TSLA", "target_price": 220.0, "condition": "below"},
        {"symbol": "MSFT", "target_price": 400.0, "condition": "above"},
    ]:
        db.add(PriceAlert(user_id=user.id, **a))
        alerts_count += 1

    # ── 7. Chart Annotations ──
    annotations_count = 0
    for ann in [
        {"symbol": "AAPL", "drawing_type": "hline", "points": [{"time": (today - timedelta(days=30)).isoformat(), "price": 178.0}], "color": "#f59e0b"},
        {"symbol": "AAPL", "drawing_type": "hline", "points": [{"time": (today - timedelta(days=30)).isoformat(), "price": 165.0}], "color": "#ef4444"},
        {"symbol": "NVDA", "drawing_type": "hline", "points": [{"time": (today - timedelta(days=20)).isoformat(), "price": 500.0}], "color": "#22c55e"},
    ]:
        db.add(ChartAnnotation(user_id=user.id, **ann))
        annotations_count += 1

    # ── 8. Audit Log ──
    audit_entries = [
        {"action": "login", "resource_type": "session", "details": {"method": "password", "browser": "Chrome"}, "days_ago": 0},
        {"action": "login", "resource_type": "session", "details": {"method": "password", "browser": "Chrome"}, "days_ago": 1},
        {"action": "import", "resource_type": "daily_bars", "details": {"symbols": 10, "bars": 2500}, "days_ago": 2},
        {"action": "update", "resource_type": "password", "details": {"changed": True}, "days_ago": 5},
        {"action": "login_failed", "resource_type": "session", "details": {"reason": "wrong_password"}, "days_ago": 7},
        {"action": "create", "resource_type": "user", "details": {"event": "registration"}, "days_ago": 30},
    ]
    for a in audit_entries:
        db.add(AuditLog(
            user_id=user.id,
            action=a["action"],
            resource_type=a["resource_type"],
            details=a["details"],
            ip_address="127.0.0.1",
            created_at=now - timedelta(days=a["days_ago"]),
        ))

    await db.flush()

    return {
        "status": "ok",
        "seeded": {
            "bars": len(all_bars),
            "symbols": len(symbols_config),
            "setups": len(setups_data),
            "trades": len(trades_data),
            "watchlists": 4,
            "reference_mappings": 10,
            "price_alerts": alerts_count,
            "annotations": annotations_count,
            "audit_entries": len(audit_entries),
        },
    }
