"""Backtest endpoints: run historical simulations on stored bar data."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.backtest.replay import ExecutionConfig
from backend.app.backtest.report import build_report
from backend.app.market_data.models import Bar as MarketBar

from ..deps import get_current_user, get_db
from ..models import DailyBar, User
from ..schemas import BacktestRequest, BacktestResult

router = APIRouter(prefix="/api/backtest", tags=["backtest"])


@router.post("/run", response_model=BacktestResult)
async def run_backtest(
    body: BacktestRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Run a backtest simulation on stored bars.

    Loads daily bars from the database, groups them by symbol,
    and delegates to the backtest report builder with the requested
    execution assumptions (fees, slippage).
    """
    # Build the query for all bars
    bar_query = select(DailyBar)
    if body.symbols:
        normalized = [s.upper() for s in body.symbols]
        bar_query = bar_query.where(DailyBar.symbol.in_(normalized))
    bar_query = bar_query.order_by(DailyBar.symbol, DailyBar.session)

    result = await db.execute(bar_query)
    rows = result.scalars().all()

    # Group bars by symbol (same pattern as screener.py lines 94-104)
    series: dict[str, list[MarketBar]] = {}
    for row in rows:
        bar = MarketBar(
            session=row.session,
            open=row.open,
            high=row.high,
            low=row.low,
            close=row.close,
            volume=row.volume,
        )
        series.setdefault(row.symbol, []).append(bar)

    execution = ExecutionConfig(
        fee_bps=body.fee_bps,
        slippage_bps=body.slippage_bps,
    )

    # CPU-bound work: run in a thread
    report = await asyncio.to_thread(build_report, series, execution)

    return BacktestResult(
        assumptions=report["assumptions"],
        summary=report["summary"],
        signals=report["signals"],
        untriggered=report["untriggered_setups"],
    )
