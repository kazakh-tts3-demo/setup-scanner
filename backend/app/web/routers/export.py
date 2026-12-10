"""Export endpoints: CSV/JSON download for setups, trades, and bars."""

from __future__ import annotations

import csv
import io
from datetime import date

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import DailyBar, JournalEntry, SetupRecord, User

router = APIRouter(prefix="/api/export", tags=["export"])


def _csv_response(rows: list[dict], filename: str) -> StreamingResponse:
    """Build a StreamingResponse with CSV content from a list of dicts."""
    if not rows:
        output = io.StringIO("")
    else:
        output = io.StringIO()
        writer = csv.DictWriter(output, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    output.seek(0)
    return StreamingResponse(
        output,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/setups")
async def export_setups(
    format: str = Query("json", pattern=r"^(csv|json)$"),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Export all setups as CSV or JSON."""
    result = await db.execute(
        select(SetupRecord).order_by(SetupRecord.detected_session.desc())
    )
    setups = result.scalars().all()

    rows = [
        {
            "symbol": s.symbol,
            "direction": s.direction,
            "status": s.status,
            "grade": s.grade or "",
            "spring_type": s.spring_type if s.spring_type is not None else "",
            "entry": s.entry if s.entry is not None else "",
            "stop": s.stop if s.stop is not None else "",
            "tp1": s.tp1 if s.tp1 is not None else "",
            "tp2": s.tp2 if s.tp2 is not None else "",
            "trigger_date": s.trigger_date.isoformat() if s.trigger_date else "",
            "detected_session": s.detected_session.isoformat(),
        }
        for s in setups
    ]

    if format == "csv":
        return _csv_response(rows, "setups.csv")
    return rows


@router.get("/trades")
async def export_trades(
    format: str = Query("json", pattern=r"^(csv|json)$"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Export user's trades as CSV or JSON."""
    result = await db.execute(
        select(JournalEntry)
        .where(JournalEntry.user_id == current_user.id)
        .order_by(JournalEntry.opened_at.desc())
    )
    trades = result.scalars().all()

    rows = [
        {
            "symbol": t.symbol,
            "direction": t.direction,
            "entry_price": t.entry_price,
            "exit_price": t.exit_price if t.exit_price is not None else "",
            "stop_price": t.stop_price,
            "size": t.size,
            "fees": t.fees,
            "pnl": t.pnl if t.pnl is not None else "",
            "net_r": t.net_r if t.net_r is not None else "",
            "status": t.status,
            "opened_at": t.opened_at.isoformat() if t.opened_at else "",
            "closed_at": t.closed_at.isoformat() if t.closed_at else "",
        }
        for t in trades
    ]

    if format == "csv":
        return _csv_response(rows, "trades.csv")
    return rows


@router.get("/bars/{symbol}")
async def export_bars(
    symbol: str,
    format: str = Query("json", pattern=r"^(csv|json)$"),
    start: date | None = Query(None),
    end: date | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Export OHLCV bars for a symbol as CSV or JSON."""
    normalized = symbol.upper()
    query = select(DailyBar).where(DailyBar.symbol == normalized)

    if start:
        query = query.where(DailyBar.session >= start)
    if end:
        query = query.where(DailyBar.session <= end)

    query = query.order_by(DailyBar.session.asc())
    result = await db.execute(query)
    bars = result.scalars().all()

    rows = [
        {
            "session": b.session.isoformat(),
            "open": b.open,
            "high": b.high,
            "low": b.low,
            "close": b.close,
            "volume": b.volume,
        }
        for b in bars
    ]

    if format == "csv":
        return _csv_response(rows, f"{normalized}_bars.csv")
    return rows
