"""Journal endpoints: CRUD for trades and performance statistics."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import JournalEntry, SetupRecord, User
from ..schemas import JournalCreate, JournalOut, JournalStats, JournalUpdate

router = APIRouter(prefix="/api/journal", tags=["journal"])


@router.get("/trades", response_model=list[JournalOut])
async def list_trades(
    response: Response,
    status_filter: str | None = Query(None, alias="status"),
    symbol: str | None = Query(None),
    direction: str | None = Query(None),
    sort: str = Query("opened_at"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List the current user's journal trades with optional filters."""
    query = select(JournalEntry).where(JournalEntry.user_id == current_user.id)

    if status_filter:
        query = query.where(JournalEntry.status == status_filter)
    if symbol:
        query = query.where(JournalEntry.symbol == symbol.upper())
    if direction:
        query = query.where(JournalEntry.direction == direction)

    # Count total before pagination
    count_result = await db.execute(select(func.count()).select_from(query.subquery()))
    total = count_result.scalar()
    response.headers["X-Total-Count"] = str(total)
    response.headers["Access-Control-Expose-Headers"] = "X-Total-Count"

    sort_column = getattr(JournalEntry, sort, JournalEntry.opened_at)
    query = query.order_by(sort_column.desc()).offset(offset).limit(limit)

    result = await db.execute(query)
    return result.scalars().all()


@router.post("/trades", response_model=JournalOut, status_code=status.HTTP_201_CREATED)
async def create_trade(
    body: JournalCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a new journal trade entry, optionally linked to a setup."""
    # Validate setup_id if provided
    if body.setup_id is not None:
        result = await db.execute(
            select(SetupRecord).where(SetupRecord.id == body.setup_id)
        )
        if result.scalar_one_or_none() is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Linked setup not found",
            )

    entry = JournalEntry(
        user_id=current_user.id,
        setup_id=body.setup_id,
        symbol=body.symbol.upper(),
        direction=body.direction,
        entry_price=body.entry_price,
        exit_price=body.exit_price,
        stop_price=body.stop_price,
        size=body.size,
        fees=body.fees,
        status="open",
        notes=body.notes,
        tags=body.tags,
    )

    # Auto-compute PnL if exit is provided on creation
    if body.exit_price is not None:
        entry.status = "closed"
        entry.closed_at = datetime.now(timezone.utc)
        _compute_pnl(entry)

    db.add(entry)
    await db.flush()
    return entry


@router.put("/trades/{trade_id}", response_model=JournalOut)
async def update_trade(
    trade_id: uuid.UUID,
    body: JournalUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update an existing journal trade entry."""
    result = await db.execute(
        select(JournalEntry).where(
            JournalEntry.id == trade_id,
            JournalEntry.user_id == current_user.id,
        )
    )
    entry = result.scalar_one_or_none()
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Trade not found",
        )

    update_data = body.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(entry, field, value)

    # Auto-close if exit_price is now set
    if entry.exit_price is not None and entry.status == "open":
        entry.status = "closed"
        entry.closed_at = datetime.now(timezone.utc)

    # Recompute PnL when trade has both entry and exit
    if entry.exit_price is not None:
        _compute_pnl(entry)

    await db.flush()
    return entry


@router.delete("/trades/{trade_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_trade(
    trade_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete a journal trade entry."""
    result = await db.execute(
        select(JournalEntry).where(
            JournalEntry.id == trade_id,
            JournalEntry.user_id == current_user.id,
        )
    )
    entry = result.scalar_one_or_none()
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Trade not found",
        )

    await db.delete(entry)
    await db.flush()


@router.get("/stats", response_model=JournalStats)
async def trade_stats(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Compute trade statistics: win rate, avg R, expectancy, profit factor."""
    result = await db.execute(
        select(JournalEntry).where(JournalEntry.user_id == current_user.id)
    )
    trades = result.scalars().all()

    total = len(trades)
    open_trades = sum(1 for t in trades if t.status == "open")
    closed = [t for t in trades if t.status == "closed"]
    closed_count = len(closed)
    total_pnl = sum(t.pnl or 0 for t in closed)

    # Win rate
    wins = [t for t in closed if t.pnl is not None and t.pnl > 0]
    losses = [t for t in closed if t.pnl is not None and t.pnl < 0]
    win_rate = len(wins) / closed_count if closed_count > 0 else None

    # Avg R
    r_values = [t.net_r for t in closed if t.net_r is not None]
    avg_r = sum(r_values) / len(r_values) if r_values else None

    # Expectancy: average R per trade
    expectancy = avg_r  # Same as avg R when measured in R-multiples

    # Profit factor: gross wins / gross losses
    gross_wins = sum(t.pnl for t in wins if t.pnl is not None)
    gross_losses = abs(sum(t.pnl for t in losses if t.pnl is not None))
    profit_factor = gross_wins / gross_losses if gross_losses > 0 else None

    # Breakdown by grade (from linked setups)
    by_grade: dict[str, dict] = {}
    for trade in closed:
        if trade.setup_id is not None:
            setup_result = await db.execute(
                select(SetupRecord.grade).where(SetupRecord.id == trade.setup_id)
            )
            grade = setup_result.scalar_one_or_none() or "ungraded"
        else:
            grade = "ungraded"

        if grade not in by_grade:
            by_grade[grade] = {"count": 0, "pnl": 0.0, "wins": 0}
        by_grade[grade]["count"] += 1
        by_grade[grade]["pnl"] += trade.pnl or 0
        if trade.pnl is not None and trade.pnl > 0:
            by_grade[grade]["wins"] += 1

    for grade_key in by_grade:
        count = by_grade[grade_key]["count"]
        by_grade[grade_key]["win_rate"] = (
            by_grade[grade_key]["wins"] / count if count > 0 else 0
        )

    # Breakdown by direction
    by_direction: dict[str, dict] = {}
    for trade in closed:
        d = trade.direction
        if d not in by_direction:
            by_direction[d] = {"count": 0, "pnl": 0.0, "wins": 0}
        by_direction[d]["count"] += 1
        by_direction[d]["pnl"] += trade.pnl or 0
        if trade.pnl is not None and trade.pnl > 0:
            by_direction[d]["wins"] += 1

    for d_key in by_direction:
        count = by_direction[d_key]["count"]
        by_direction[d_key]["win_rate"] = (
            by_direction[d_key]["wins"] / count if count > 0 else 0
        )

    return JournalStats(
        total_trades=total,
        open_trades=open_trades,
        closed_trades=closed_count,
        win_rate=win_rate,
        avg_r=avg_r,
        expectancy=expectancy,
        profit_factor=profit_factor,
        total_pnl=total_pnl,
        by_grade=by_grade if by_grade else None,
        by_direction=by_direction if by_direction else None,
    )


def _compute_pnl(entry: JournalEntry) -> None:
    """Recompute PnL and net R from entry/exit/stop prices."""
    if entry.exit_price is None:
        return
    if entry.direction == "long":
        entry.pnl = (entry.exit_price - entry.entry_price) * entry.size - entry.fees
        risk = entry.entry_price - entry.stop_price
    else:
        entry.pnl = (entry.entry_price - entry.exit_price) * entry.size - entry.fees
        risk = entry.stop_price - entry.entry_price

    if risk > 0 and entry.size > 0:
        risk_dollars = risk * entry.size
        entry.net_r = entry.pnl / risk_dollars
    else:
        entry.net_r = None
