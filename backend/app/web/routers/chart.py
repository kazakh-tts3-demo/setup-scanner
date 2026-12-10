"""Chart data endpoints: OHLCV bars and setup overlays for TradingView."""

from __future__ import annotations

from collections import OrderedDict
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import DailyBar, SetupRecord, User
from ..schemas import BarOut, RelativeStrengthPoint, SetupOut

router = APIRouter(prefix="/api/chart", tags=["chart"])


def _aggregate_bars(bars: list, period: str) -> list[dict]:
    """Aggregate daily bars into weekly or monthly OHLCV.

    Args:
        bars: list of DailyBar ORM objects (already sorted by session asc).
        period: 'weekly' or 'monthly'.

    Returns:
        list of dicts matching BarOut schema fields.
    """
    groups: OrderedDict[str, list] = OrderedDict()

    for bar in bars:
        if period == "weekly":
            # Group by ISO year + week number (Mon-Fri grouping)
            iso = bar.session.isocalendar()
            key = f"{iso[0]}-W{iso[1]:02d}"
        else:
            # Monthly: group by year-month
            key = f"{bar.session.year}-{bar.session.month:02d}"
        groups.setdefault(key, []).append(bar)

    aggregated = []
    for group_bars in groups.values():
        aggregated.append({
            "session": group_bars[0].session,  # first day of the group
            "open": group_bars[0].open,
            "high": max(b.high for b in group_bars),
            "low": min(b.low for b in group_bars),
            "close": group_bars[-1].close,
            "volume": sum(b.volume for b in group_bars),
        })

    return aggregated


@router.get("/{symbol}/bars", response_model=list[BarOut])
async def get_bars(
    symbol: str,
    start: date | None = Query(None),
    end: date | None = Query(None),
    limit: int = Query(500, ge=1, le=5000),
    timeframe: str = Query("daily", pattern=r"^(daily|weekly|monthly)$"),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Return OHLCV bars for a symbol, suitable for TradingView lightweight charts.

    If no date range is specified, returns the most recent `limit` bars.
    Supports daily (default), weekly, and monthly timeframes via aggregation.
    """
    normalized = symbol.upper()
    query = select(DailyBar).where(DailyBar.symbol == normalized)

    if start:
        query = query.where(DailyBar.session >= start)
    if end:
        query = query.where(DailyBar.session <= end)

    # For aggregated timeframes, fetch more daily bars to ensure enough output
    fetch_limit = limit if timeframe == "daily" else limit * 7
    query = query.order_by(DailyBar.session.asc()).limit(fetch_limit)

    result = await db.execute(query)
    bars = result.scalars().all()

    if not bars:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No bars found for {normalized}",
        )

    if timeframe in ("weekly", "monthly"):
        return _aggregate_bars(bars, timeframe)

    return bars


@router.get("/{symbol}/setups", response_model=list[SetupOut])
async def get_symbol_setups(
    symbol: str,
    start: date | None = Query(None),
    end: date | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Return setups for a symbol, overlaid on chart data.

    Filtered by detected_session within the given date range.
    """
    normalized = symbol.upper()
    query = select(SetupRecord).where(SetupRecord.symbol == normalized)

    if start:
        query = query.where(SetupRecord.detected_session >= start)
    if end:
        query = query.where(SetupRecord.detected_session <= end)

    query = query.order_by(SetupRecord.detected_session.desc()).limit(50)

    result = await db.execute(query)
    return result.scalars().all()


@router.get("/{symbol}/relative-strength", response_model=list[RelativeStrengthPoint])
async def relative_strength(
    symbol: str,
    benchmark: str = Query("SPY"),
    timeframe: str = Query("daily", pattern=r"^(daily|weekly|monthly)$"),
    limit: int = Query(500, ge=1, le=5000),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Compute relative strength of symbol vs benchmark, normalized to 100."""
    sym = symbol.upper()
    bench = benchmark.upper()

    sym_result = await db.execute(
        select(DailyBar)
        .where(DailyBar.symbol == sym)
        .order_by(DailyBar.session.asc())
        .limit(limit * 2)
    )
    sym_bars = sym_result.scalars().all()

    bench_result = await db.execute(
        select(DailyBar)
        .where(DailyBar.symbol == bench)
        .order_by(DailyBar.session.asc())
        .limit(limit * 2)
    )
    bench_bars = bench_result.scalars().all()

    if not sym_bars or not bench_bars:
        raise HTTPException(status_code=404, detail="Insufficient data for relative strength")

    bench_map = {b.session: b.close for b in bench_bars}

    points: list[dict] = []
    first_ratio = None
    for bar in sym_bars:
        bench_close = bench_map.get(bar.session)
        if bench_close is None or bench_close == 0:
            continue
        ratio = bar.close / bench_close
        if first_ratio is None:
            first_ratio = ratio
        normalized = (ratio / first_ratio) * 100
        points.append({"session": bar.session, "value": round(normalized, 4)})

    if timeframe != "daily" and points:
        from collections import OrderedDict
        groups: OrderedDict[str, list] = OrderedDict()
        for pt in points:
            s = pt["session"]
            if timeframe == "weekly":
                iso = s.isocalendar()
                key = f"{iso[0]}-W{iso[1]:02d}"
            else:
                key = f"{s.year}-{s.month:02d}"
            groups.setdefault(key, []).append(pt)
        points = [group[-1] for group in groups.values()]

    return points[-limit:]
