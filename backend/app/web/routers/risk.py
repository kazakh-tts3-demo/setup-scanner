"""Risk management endpoints: portfolio exposure, sector concentration, VaR."""

from __future__ import annotations

from collections import defaultdict

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import JournalEntry, ReferenceMapping, User
from ..schemas import PositionConcentration, RiskSummary, SectorExposure

router = APIRouter(prefix="/api/risk", tags=["risk"])


@router.get("/summary", summary="Portfolio risk analysis (exposure, VaR, concentration)", response_model=RiskSummary)
async def risk_summary(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Compute portfolio risk metrics from open positions."""
    result = await db.execute(
        select(JournalEntry).where(
            JournalEntry.user_id == current_user.id,
            JournalEntry.status == "open",
        )
    )
    open_trades = result.scalars().all()

    account_size = current_user.account_size or 100_000

    # Look up sector mappings for all symbols
    symbols = list({t.symbol for t in open_trades})
    sector_map: dict[str, str] = {}
    if symbols:
        ref_result = await db.execute(
            select(ReferenceMapping).where(ReferenceMapping.symbol.in_(symbols))
        )
        for ref in ref_result.scalars().all():
            if ref.sector:
                sector_map[ref.symbol] = ref.sector

    total_exposure = 0.0
    total_risk = 0.0
    concentration: list[PositionConcentration] = []
    sector_totals: dict[str, float] = defaultdict(float)

    for trade in open_trades:
        pos_value = trade.entry_price * trade.size
        risk_dollars = abs(trade.entry_price - trade.stop_price) * trade.size

        total_exposure += pos_value
        total_risk += risk_dollars

        sector = sector_map.get(trade.symbol, "Unknown")
        sector_totals[sector] += pos_value

        concentration.append(PositionConcentration(
            symbol=trade.symbol,
            direction=trade.direction,
            position_value=round(pos_value, 2),
            risk_dollars=round(risk_dollars, 2),
            pct_of_account=round(pos_value / account_size * 100, 2) if account_size > 0 else 0,
        ))

    concentration.sort(key=lambda c: c.position_value, reverse=True)

    sector_exposure = [
        SectorExposure(
            sector=sector,
            exposure=round(exp, 2),
            pct=round(exp / total_exposure * 100, 2) if total_exposure > 0 else 0,
        )
        for sector, exp in sorted(sector_totals.items(), key=lambda x: x[1], reverse=True)
    ]

    max_pos = max((c.position_value for c in concentration), default=0)

    return RiskSummary(
        total_exposure=round(total_exposure, 2),
        num_open_positions=len(open_trades),
        max_position_pct=round(max_pos / account_size * 100, 2) if account_size > 0 and max_pos > 0 else None,
        sector_exposure=sector_exposure,
        total_risk_dollars=round(total_risk, 2),
        risk_pct_of_account=round(total_risk / account_size * 100, 2) if account_size > 0 else None,
        daily_var=round(total_exposure * 0.02, 2) if total_exposure > 0 else None,
        concentration=concentration,
    )
