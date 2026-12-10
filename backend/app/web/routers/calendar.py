"""Trading calendar endpoints."""

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func, case, extract
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import JournalEntry, User
from ..schemas import CalendarDay

router = APIRouter(prefix="/api/calendar", tags=["calendar"])


@router.get("", response_model=list[CalendarDay])
async def get_calendar(
    year: int = Query(..., ge=2000, le=2100),
    month: int = Query(..., ge=1, le=12),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    start = date(year, month, 1)
    if month == 12:
        end = date(year + 1, 1, 1)
    else:
        end = date(year, month + 1, 1)

    opened_q = (
        select(
            func.date(JournalEntry.opened_at).label("day"),
            func.count().label("entries"),
        )
        .where(
            JournalEntry.user_id == current_user.id,
            func.date(JournalEntry.opened_at) >= start,
            func.date(JournalEntry.opened_at) < end,
        )
        .group_by(func.date(JournalEntry.opened_at))
    )
    opened_result = await db.execute(opened_q)
    entries_by_day = {str(r.day): r.entries for r in opened_result.all()}

    closed_q = (
        select(
            func.date(JournalEntry.closed_at).label("day"),
            func.count().label("exits"),
            func.coalesce(func.sum(JournalEntry.pnl), 0.0).label("pnl"),
        )
        .where(
            JournalEntry.user_id == current_user.id,
            JournalEntry.closed_at.is_not(None),
            func.date(JournalEntry.closed_at) >= start,
            func.date(JournalEntry.closed_at) < end,
        )
        .group_by(func.date(JournalEntry.closed_at))
    )
    closed_result = await db.execute(closed_q)
    closed_by_day = {str(r.day): {"exits": r.exits, "pnl": float(r.pnl)} for r in closed_result.all()}

    all_days = set(entries_by_day.keys()) | set(closed_by_day.keys())
    days = []
    for d in sorted(all_days):
        entries = entries_by_day.get(d, 0)
        closed = closed_by_day.get(d, {"exits": 0, "pnl": 0.0})
        days.append(CalendarDay(
            date=d,
            trades_count=entries + closed["exits"],
            pnl=closed["pnl"],
            entries=entries,
            exits=closed["exits"],
        ))
    return days
