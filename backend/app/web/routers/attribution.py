"""Performance attribution endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import JournalEntry, SetupRecord, User
from ..schemas import AttributionData, AttributionDimension

router = APIRouter(prefix="/api/attribution", tags=["attribution"])


def _build_dimension(trades: list, key_fn) -> list[AttributionDimension]:
    groups: dict[str, list] = {}
    for t in trades:
        k = key_fn(t)
        if k is None:
            k = "Unknown"
        groups.setdefault(str(k), []).append(t)

    result = []
    for label, group_trades in sorted(groups.items()):
        pnl = sum(t.pnl or 0 for t in group_trades)
        total = len(group_trades)
        wins = sum(1 for t in group_trades if (t.pnl or 0) > 0)
        win_rate = round(wins / total * 100, 1) if total > 0 else None
        result.append(AttributionDimension(
            label=label, pnl=round(pnl, 2), trades=total, win_rate=win_rate
        ))
    return result


WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


@router.get("", response_model=AttributionData)
async def get_attribution(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JournalEntry)
        .where(JournalEntry.user_id == current_user.id, JournalEntry.status == "closed")
    )
    trades = list(result.scalars().all())

    setup_ids = [t.setup_id for t in trades if t.setup_id]
    setups_map = {}
    if setup_ids:
        sr = await db.execute(select(SetupRecord).where(SetupRecord.id.in_(setup_ids)))
        setups_map = {s.id: s for s in sr.scalars().all()}

    return AttributionData(
        by_symbol=_build_dimension(trades, lambda t: t.symbol),
        by_direction=_build_dimension(trades, lambda t: t.direction),
        by_grade=_build_dimension(trades, lambda t: setups_map.get(t.setup_id, None) and setups_map[t.setup_id].grade),
        by_month=_build_dimension(trades, lambda t: t.closed_at.strftime("%Y-%m") if t.closed_at else None),
        by_weekday=_build_dimension(trades, lambda t: WEEKDAYS[t.closed_at.weekday()] if t.closed_at else None),
    )
