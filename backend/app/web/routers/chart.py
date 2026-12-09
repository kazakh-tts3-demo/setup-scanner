"""Chart data endpoints: OHLCV bars and setup overlays for TradingView."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import DailyBar, SetupRecord, User
from ..schemas import BarOut, SetupOut

router = APIRouter(prefix="/api/chart", tags=["chart"])


@router.get("/{symbol}/bars", response_model=list[BarOut])
async def get_bars(
    symbol: str,
    start: date | None = Query(None),
    end: date | None = Query(None),
    limit: int = Query(500, ge=1, le=5000),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Return OHLCV bars for a symbol, suitable for TradingView lightweight charts.

    If no date range is specified, returns the most recent `limit` bars.
    """
    normalized = symbol.upper()
    query = select(DailyBar).where(DailyBar.symbol == normalized)

    if start:
        query = query.where(DailyBar.session >= start)
    if end:
        query = query.where(DailyBar.session <= end)

    query = query.order_by(DailyBar.session.asc()).limit(limit)

    result = await db.execute(query)
    bars = result.scalars().all()

    if not bars:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No bars found for {normalized}",
        )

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
