"""Sector endpoints: sector ETF relative strength rankings."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import DailyBar, User
from ..schemas import SectorStrength

router = APIRouter(prefix="/api/sectors", tags=["sectors"])

# Standard sector ETFs with human-readable names
SECTOR_ETFS: dict[str, str] = {
    "XLK": "Technology",
    "XLF": "Financials",
    "XLV": "Health Care",
    "XLE": "Energy",
    "XLI": "Industrials",
    "XLP": "Consumer Staples",
    "XLY": "Consumer Discretionary",
    "XLU": "Utilities",
    "XLB": "Materials",
    "XLRE": "Real Estate",
    "XLC": "Communication Services",
}

BENCHMARK = "SPY"

# Approximate trading sessions for each calendar period
PERIODS = {"1m": 21, "3m": 63, "6m": 126}


def _compute_return(bars: list[DailyBar], lookback: int) -> float | None:
    if len(bars) < 2:
        return None
    idx = max(0, len(bars) - lookback)
    start_close = bars[idx].close
    end_close = bars[-1].close
    if start_close <= 0:
        return None
    return (end_close / start_close - 1) * 100


@router.get("", response_model=list[SectorStrength])
async def sector_rankings(
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Rank sector ETFs by relative strength vs SPY over 1, 3, and 6 months."""
    all_symbols = list(SECTOR_ETFS.keys()) + [BENCHMARK]

    result = await db.execute(
        select(DailyBar)
        .where(DailyBar.symbol.in_(all_symbols))
        .order_by(DailyBar.symbol, DailyBar.session.asc())
    )
    rows = result.scalars().all()

    bars_by_symbol: dict[str, list[DailyBar]] = {}
    for row in rows:
        bars_by_symbol.setdefault(row.symbol, []).append(row)

    spy_bars = bars_by_symbol.get(BENCHMARK, [])
    if len(spy_bars) < 2:
        return []

    spy_returns = {
        label: _compute_return(spy_bars, sessions) or 0
        for label, sessions in PERIODS.items()
    }

    rankings: list[SectorStrength] = []
    for etf, name in SECTOR_ETFS.items():
        etf_bars = bars_by_symbol.get(etf, [])
        if len(etf_bars) < 2:
            continue

        strength: dict[str, float] = {}
        for label, sessions in PERIODS.items():
            etf_ret = _compute_return(etf_bars, sessions)
            if etf_ret is not None:
                strength[label] = round(etf_ret - spy_returns[label], 2)
            else:
                strength[label] = 0.0

        rankings.append(SectorStrength(
            symbol=etf,
            name=name,
            strength_1m=strength["1m"],
            strength_3m=strength["3m"],
            strength_6m=strength["6m"],
        ))

    rankings.sort(key=lambda s: s.strength_3m, reverse=True)
    return rankings
