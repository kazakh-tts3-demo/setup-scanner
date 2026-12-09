"""Dashboard endpoints: aggregated summary statistics."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import DailyBar, JournalEntry, SetupRecord, User
from ..schemas import DashboardSummary

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/summary", response_model=DashboardSummary)
async def dashboard_summary(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return aggregated dashboard statistics for the current user."""
    # Count setups by status
    status_result = await db.execute(
        select(SetupRecord.status, func.count()).group_by(SetupRecord.status)
    )
    setups_by_status: dict[str, int] = {}
    total_setups = 0
    for status_val, count in status_result.all():
        setups_by_status[status_val] = count
        total_setups += count

    # Journal trade stats for current user
    trades_result = await db.execute(
        select(JournalEntry).where(JournalEntry.user_id == current_user.id)
    )
    trades = trades_result.scalars().all()

    open_trades = sum(1 for t in trades if t.status == "open")
    closed = [t for t in trades if t.status == "closed"]
    total_pnl = sum(t.pnl or 0 for t in closed)

    wins = [t for t in closed if t.pnl is not None and t.pnl > 0]
    win_rate = len(wins) / len(closed) if closed else None

    # Latest bar date
    latest_result = await db.execute(select(func.max(DailyBar.session)))
    latest_bar_date = latest_result.scalar_one_or_none()

    # Distinct symbol count
    symbols_result = await db.execute(
        select(func.count(func.distinct(DailyBar.symbol)))
    )
    symbols_count = symbols_result.scalar_one_or_none() or 0

    return DashboardSummary(
        total_setups=total_setups,
        setups_by_status=setups_by_status,
        open_trades=open_trades,
        total_pnl=total_pnl,
        win_rate=win_rate,
        latest_bar_date=latest_bar_date,
        symbols_count=symbols_count,
    )
