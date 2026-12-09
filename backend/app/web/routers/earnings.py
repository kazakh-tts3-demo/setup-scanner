"""Earnings calendar endpoints: fetch upcoming earnings dates for symbols."""

from __future__ import annotations

import csv
import io
import logging
import time

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..config import settings
from ..deps import get_current_user
from ..models import User
from ..schemas import EarningsEvent

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/earnings", tags=["earnings"])

# In-memory cache: (timestamp, list[EarningsEvent])
_cache: tuple[float, list[EarningsEvent]] | None = None
_CACHE_TTL = 24 * 60 * 60  # 24 hours

ALPHA_VANTAGE_URL = "https://www.alphavantage.co/query"


async def _fetch_all_earnings() -> list[EarningsEvent]:
    """Fetch the full earnings calendar from Alpha Vantage CSV endpoint."""
    global _cache
    now = time.monotonic()

    if _cache is not None:
        cached_at, cached_items = _cache
        if now - cached_at < _CACHE_TTL:
            return cached_items

    api_key = settings.alphavantage_api_key or "demo"

    events: list[EarningsEvent] = []
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(
                ALPHA_VANTAGE_URL,
                params={
                    "function": "EARNINGS_CALENDAR",
                    "horizon": "3month",
                    "apikey": api_key,
                },
            )
            response.raise_for_status()

        reader = csv.DictReader(io.StringIO(response.text))
        for row in reader:
            symbol = row.get("symbol", "").strip().upper()
            report_date = row.get("reportDate", "").strip()
            fiscal_quarter = row.get("fiscalDateEnding", "").strip() or None
            estimate_str = row.get("estimate", "").strip()

            if not symbol or not report_date:
                continue

            estimate: float | None = None
            if estimate_str:
                try:
                    estimate = float(estimate_str)
                except ValueError:
                    pass

            events.append(
                EarningsEvent(
                    symbol=symbol,
                    report_date=report_date,
                    fiscal_quarter=fiscal_quarter,
                    estimate=estimate,
                )
            )

    except httpx.HTTPError as exc:
        logger.warning("Failed to fetch earnings calendar: %s", exc)
    except Exception as exc:
        logger.warning("Error parsing earnings calendar: %s", exc)

    _cache = (now, events)
    return events


@router.get("/upcoming", response_model=list[EarningsEvent])
async def get_upcoming_earnings(
    symbols: str = Query("", description="Comma-separated symbols to filter"),
    _user: User = Depends(get_current_user),
):
    """Return upcoming earnings dates, optionally filtered by symbols."""
    if not settings.alphavantage_api_key:
        return []

    all_events = await _fetch_all_earnings()

    if not symbols.strip():
        # Return all, sorted by date
        return sorted(all_events, key=lambda e: e.report_date)

    requested = {s.strip().upper() for s in symbols.split(",") if s.strip()}
    filtered = [e for e in all_events if e.symbol in requested]
    return sorted(filtered, key=lambda e: e.report_date)


@router.get("/symbol/{symbol}", response_model=list[EarningsEvent])
async def get_symbol_earnings(
    symbol: str,
    _user: User = Depends(get_current_user),
):
    """Return earnings events for a single symbol."""
    if not settings.alphavantage_api_key:
        return []

    normalized = symbol.upper().strip()
    if not normalized:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Symbol must not be empty",
        )

    all_events = await _fetch_all_earnings()
    filtered = [e for e in all_events if e.symbol == normalized]
    return sorted(filtered, key=lambda e: e.report_date)
