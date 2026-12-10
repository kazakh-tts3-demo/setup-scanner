"""Data management endpoints: CSV import, symbol listing, bar deletion, provider fetch."""

import asyncio
import os
import tempfile
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from sqlalchemy import delete, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.market_data.files import read_csv
from backend.app.market_data.providers import CCXTDaily, MassiveDaily

from ..config import settings
from ..deps import get_current_user, get_db
from ..models import DailyBar, User
from ..schemas import FetchHistoryRequest, FetchSessionRequest, ImportResult
from ..ws import manager

router = APIRouter(prefix="/api/data", tags=["data"])


@router.post("/import-csv", response_model=ImportResult)
async def import_csv(
    file: UploadFile,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Accept a CSV upload, parse it, and upsert bars into the database."""
    tmp_path: str | None = None
    try:
        # Save uploaded file to a temporary location
        with tempfile.NamedTemporaryFile(
            suffix=".csv", delete=False
        ) as tmp:
            tmp_path = tmp.name
            content = await file.read()
            tmp.write(content)

        # Parse the CSV using the market_data reader
        try:
            series = read_csv(Path(tmp_path))
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            )
    finally:
        if tmp_path is not None:
            os.unlink(tmp_path)

    bars_inserted = 0
    bars_updated = 0

    # Flatten all bars into dicts and upsert in chunks of 1000
    rows: list[dict] = []
    for symbol, bars in series.items():
        for bar in bars:
            rows.append(
                {
                    "symbol": symbol,
                    "session": bar.session,
                    "open": bar.open,
                    "high": bar.high,
                    "low": bar.low,
                    "close": bar.close,
                    "volume": bar.volume,
                }
            )

    for i in range(0, len(rows), 1000):
        chunk = rows[i : i + 1000]
        stmt = pg_insert(DailyBar).values(chunk)
        stmt = stmt.on_conflict_do_update(
            constraint="uq_daily_bars_symbol_session",
            set_={
                "open": stmt.excluded.open,
                "high": stmt.excluded.high,
                "low": stmt.excluded.low,
                "close": stmt.excluded.close,
                "volume": stmt.excluded.volume,
            },
        )
        # Use RETURNING xmax to distinguish inserts from updates:
        # xmax == 0 means a fresh insert, xmax != 0 means an update
        result = await db.execute(
            stmt.returning(text("xmax"))
        )
        for (xmax,) in result:
            if xmax == 0:
                bars_inserted += 1
            else:
                bars_updated += 1

    asyncio.create_task(
        manager.broadcast({"type": "data_updated", "symbols": list(series.keys())})
    )

    return ImportResult(
        symbols_count=len(series),
        bars_inserted=bars_inserted,
        bars_updated=bars_updated,
    )


@router.get("/symbols", response_model=list[str])
async def list_symbols(
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Return all distinct symbols that have bar data."""
    result = await db.execute(
        select(DailyBar.symbol).distinct().order_by(DailyBar.symbol)
    )
    return result.scalars().all()


@router.delete("/bars/{symbol}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_bars(
    symbol: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Delete all daily bars for a given symbol."""
    normalized = symbol.upper()
    result = await db.execute(
        delete(DailyBar).where(DailyBar.symbol == normalized)
    )
    if result.rowcount == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No bars found for {normalized}",
        )


async def _upsert_bars(
    db: AsyncSession, rows: list[dict]
) -> tuple[int, int]:
    """Upsert bar rows and return (inserted, updated) counts."""
    bars_inserted = 0
    bars_updated = 0
    for i in range(0, len(rows), 1000):
        chunk = rows[i : i + 1000]
        stmt = pg_insert(DailyBar).values(chunk)
        stmt = stmt.on_conflict_do_update(
            constraint="uq_daily_bars_symbol_session",
            set_={
                "open": stmt.excluded.open,
                "high": stmt.excluded.high,
                "low": stmt.excluded.low,
                "close": stmt.excluded.close,
                "volume": stmt.excluded.volume,
            },
        )
        result = await db.execute(stmt.returning(text("xmax")))
        for (xmax,) in result:
            if xmax == 0:
                bars_inserted += 1
            else:
                bars_updated += 1
    return bars_inserted, bars_updated


@router.post("/fetch-history", response_model=ImportResult)
async def fetch_history(
    body: FetchHistoryRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Trigger a history fetch from Massive or CCXT and upsert bars into the DB."""
    if body.provider == "massive":
        if not settings.massive_api_key:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Massive API key is not configured on the server",
            )
        provider = MassiveDaily(settings.massive_api_key)
        bars = await asyncio.to_thread(
            provider.fetch_history, body.symbol.upper(), body.start, body.end
        )
        symbol = body.symbol.upper()
    elif body.provider == "ccxt":
        if not body.exchange:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Exchange is required for CCXT provider",
            )
        try:
            provider_ccxt = await asyncio.to_thread(
                CCXTDaily.from_exchange_id, body.exchange
            )
        except (ValueError, RuntimeError) as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            )
        bars = await asyncio.to_thread(
            provider_ccxt.fetch_history, body.symbol, body.start, body.end
        )
        symbol = body.symbol
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid provider",
        )

    rows = [
        {
            "symbol": symbol,
            "session": bar.session,
            "open": bar.open,
            "high": bar.high,
            "low": bar.low,
            "close": bar.close,
            "volume": bar.volume,
        }
        for bar in bars
    ]

    if not rows:
        return ImportResult(symbols_count=0, bars_inserted=0, bars_updated=0)

    bars_inserted, bars_updated = await _upsert_bars(db, rows)

    asyncio.create_task(
        manager.broadcast({"type": "data_updated", "symbols": [symbol]})
    )

    return ImportResult(
        symbols_count=1,
        bars_inserted=bars_inserted,
        bars_updated=bars_updated,
    )


@router.post("/fetch-session", response_model=ImportResult)
async def fetch_session(
    body: FetchSessionRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Fetch one full equity session from Massive and upsert all bars."""
    if not settings.massive_api_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Massive API key is not configured on the server",
        )

    provider = MassiveDaily(settings.massive_api_key)
    session_bars = await asyncio.to_thread(provider.fetch_session, body.session)

    rows = [
        {
            "symbol": symbol,
            "session": bar.session,
            "open": bar.open,
            "high": bar.high,
            "low": bar.low,
            "close": bar.close,
            "volume": bar.volume,
        }
        for symbol, bar in session_bars.items()
    ]

    if not rows:
        return ImportResult(symbols_count=0, bars_inserted=0, bars_updated=0)

    bars_inserted, bars_updated = await _upsert_bars(db, rows)

    asyncio.create_task(
        manager.broadcast({
            "type": "data_updated",
            "symbols": list(session_bars.keys()),
        })
    )

    return ImportResult(
        symbols_count=len(session_bars),
        bars_inserted=bars_inserted,
        bars_updated=bars_updated,
    )
