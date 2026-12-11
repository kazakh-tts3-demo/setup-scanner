"""Journal endpoints: CRUD for trades and performance statistics."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import JournalEntry, SetupRecord, User
from ..schemas import AdvancedStats, BulkClose, BulkIds, JournalCreate, JournalOut, JournalStats, JournalUpdate, PatternGroup, PatternPerformance, ScreenshotUpload

router = APIRouter(prefix="/api/journal", tags=["journal"])


@router.get("/trades", summary="List journal trades", response_model=list[JournalOut])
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


@router.post("/trades", summary="Create a new trade", response_model=JournalOut, status_code=status.HTTP_201_CREATED)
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


@router.get("/stats", summary="Basic trade statistics", response_model=JournalStats)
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


@router.get("/stats/advanced", summary="Advanced analytics (Sharpe, drawdown, R-distribution)", response_model=AdvancedStats)
async def advanced_stats(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Compute advanced portfolio statistics."""
    from collections import defaultdict
    from math import sqrt
    from statistics import mean, stdev

    result = await db.execute(
        select(JournalEntry)
        .where(
            JournalEntry.user_id == current_user.id,
            JournalEntry.status == "closed",
        )
        .order_by(JournalEntry.closed_at.asc())
    )
    closed = result.scalars().all()

    if not closed:
        return AdvancedStats(
            sharpe_ratio=None,
            max_drawdown_pct=None,
            monthly_returns={},
            r_distribution={},
            best_trade=None,
            worst_trade=None,
            avg_win=None,
            avg_loss=None,
            consecutive_wins=0,
            consecutive_losses=0,
        )

    account_size = current_user.account_size or 100_000

    # Monthly returns
    monthly_pnl: dict[str, float] = defaultdict(float)
    for t in closed:
        if t.closed_at and t.pnl is not None:
            key = t.closed_at.strftime("%Y-%m")
            monthly_pnl[key] += t.pnl
    monthly_returns = {k: round(v / account_size * 100, 4) for k, v in sorted(monthly_pnl.items())}

    # Sharpe ratio
    sharpe_ratio = None
    if len(monthly_returns) >= 3:
        vals = list(monthly_returns.values())
        m = mean(vals)
        s = stdev(vals)
        if s > 0:
            sharpe_ratio = round(m / s * sqrt(12), 4)

    # Max drawdown %
    cum_pnl = 0.0
    peak = 0.0
    max_dd_pct = 0.0
    for t in closed:
        cum_pnl += t.pnl or 0
        peak = max(peak, cum_pnl)
        if peak > 0:
            dd_pct = (cum_pnl - peak) / peak * 100
            max_dd_pct = min(max_dd_pct, dd_pct)

    # R-distribution
    buckets = {"<-3R": 0, "-3R to -2R": 0, "-2R to -1R": 0, "-1R to 0R": 0,
               "0R to 1R": 0, "1R to 2R": 0, "2R to 3R": 0, ">3R": 0}
    for t in closed:
        r = t.net_r
        if r is None:
            continue
        if r < -3:
            buckets["<-3R"] += 1
        elif r < -2:
            buckets["-3R to -2R"] += 1
        elif r < -1:
            buckets["-2R to -1R"] += 1
        elif r < 0:
            buckets["-1R to 0R"] += 1
        elif r < 1:
            buckets["0R to 1R"] += 1
        elif r < 2:
            buckets["1R to 2R"] += 1
        elif r < 3:
            buckets["2R to 3R"] += 1
        else:
            buckets[">3R"] += 1

    pnls = [t.pnl for t in closed if t.pnl is not None]
    wins = [p for p in pnls if p > 0]
    losses = [p for p in pnls if p < 0]

    # Consecutive wins/losses
    max_wins = max_losses = cur_wins = cur_losses = 0
    for t in closed:
        if t.pnl is not None and t.pnl > 0:
            cur_wins += 1
            cur_losses = 0
            max_wins = max(max_wins, cur_wins)
        elif t.pnl is not None and t.pnl < 0:
            cur_losses += 1
            cur_wins = 0
            max_losses = max(max_losses, cur_losses)
        else:
            cur_wins = cur_losses = 0

    return AdvancedStats(
        sharpe_ratio=sharpe_ratio,
        max_drawdown_pct=round(max_dd_pct, 2) if max_dd_pct < 0 else None,
        monthly_returns=monthly_returns,
        r_distribution=buckets,
        best_trade=max(pnls) if pnls else None,
        worst_trade=min(pnls) if pnls else None,
        avg_win=round(mean(wins), 2) if wins else None,
        avg_loss=round(mean(losses), 2) if losses else None,
        consecutive_wins=max_wins,
        consecutive_losses=max_losses,
    )


@router.get("/stats/pattern-performance", summary="Win rate by pattern grade/direction", response_model=PatternPerformance)
async def pattern_performance(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Analyze win rates by pattern grade, direction, and spring type."""
    from collections import defaultdict

    result = await db.execute(
        select(JournalEntry, SetupRecord)
        .join(SetupRecord, JournalEntry.setup_id == SetupRecord.id)
        .where(
            JournalEntry.user_id == current_user.id,
            JournalEntry.status == "closed",
            JournalEntry.setup_id.isnot(None),
        )
    )
    rows = result.all()

    def _build_groups(key_fn) -> list[PatternGroup]:
        buckets: dict[str, list] = defaultdict(list)
        for trade, setup in rows:
            label = key_fn(trade, setup)
            if label is None:
                label = "unknown"
            buckets[str(label)].append(trade)

        groups = []
        for label, trades in sorted(buckets.items()):
            total = len(trades)
            wins = sum(1 for t in trades if (t.pnl or 0) > 0)
            losses = sum(1 for t in trades if (t.pnl or 0) < 0)
            r_values = [t.net_r for t in trades if t.net_r is not None]
            groups.append(PatternGroup(
                label=label,
                total=total,
                wins=wins,
                losses=losses,
                win_rate=round(wins / total, 4) if total > 0 else None,
                avg_r=round(sum(r_values) / len(r_values), 4) if r_values else None,
                total_pnl=round(sum(t.pnl or 0 for t in trades), 2),
            ))
        return groups

    return PatternPerformance(
        by_grade=_build_groups(lambda t, s: s.grade or "ungraded"),
        by_direction=_build_groups(lambda t, s: s.direction),
        by_spring_type=_build_groups(lambda t, s: str(s.spring_type) if s.spring_type else "none"),
    )


@router.post("/trades/bulk-delete", status_code=status.HTTP_204_NO_CONTENT)
async def bulk_delete_trades(
    body: BulkIds,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete multiple trades by ID (user-scoped)."""
    from sqlalchemy import delete
    await db.execute(
        delete(JournalEntry).where(
            JournalEntry.id.in_(body.ids),
            JournalEntry.user_id == current_user.id,
        )
    )
    await db.flush()


@router.post("/trades/bulk-close", status_code=status.HTTP_200_OK)
async def bulk_close_trades(
    body: BulkClose,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Close multiple open trades with a given exit price."""
    result = await db.execute(
        select(JournalEntry).where(
            JournalEntry.id.in_(body.ids),
            JournalEntry.user_id == current_user.id,
            JournalEntry.status == "open",
        )
    )
    trades = result.scalars().all()
    for entry in trades:
        entry.exit_price = body.exit_price
        entry.status = "closed"
        entry.closed_at = datetime.now(timezone.utc)
        _compute_pnl(entry)
    await db.flush()
    return {"closed": len(trades)}


@router.post("/trades/{trade_id}/screenshot", response_model=JournalOut)
async def add_screenshot(
    trade_id: uuid.UUID,
    body: ScreenshotUpload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(JournalEntry).where(
            JournalEntry.id == trade_id,
            JournalEntry.user_id == current_user.id,
        )
    )
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trade not found")

    screenshots = list(entry.screenshots or [])
    if len(screenshots) >= 3:
        raise HTTPException(status_code=400, detail="Maximum 3 screenshots per trade")

    screenshots.append({"image": body.image, "caption": body.caption})
    entry.screenshots = screenshots
    await db.flush()
    await db.refresh(entry)
    return entry


@router.delete("/trades/{trade_id}/screenshot/{index}", response_model=JournalOut)
async def remove_screenshot(
    trade_id: uuid.UUID,
    index: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(JournalEntry).where(
            JournalEntry.id == trade_id,
            JournalEntry.user_id == current_user.id,
        )
    )
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trade not found")

    screenshots = list(entry.screenshots or [])
    if index < 0 or index >= len(screenshots):
        raise HTTPException(status_code=400, detail="Invalid screenshot index")

    screenshots.pop(index)
    entry.screenshots = screenshots
    await db.flush()
    await db.refresh(entry)
    return entry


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
