"""Screener endpoints: list setups, trigger a scan, and get setup detail."""

from __future__ import annotations

import uuid
from dataclasses import asdict
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.market_data.models import Bar as MarketBar
from backend.app.scanner import DetectorConfig, scan as run_scan
from backend.app.strategy.levels import calculate_levels
from backend.app.strategy.grading import GradeInputs, grade_setup

from ..deps import get_current_user, get_db
from ..models import DailyBar, SetupRecord, User
from ..schemas import ScanRequest, ScanResult, SetupOut

router = APIRouter(prefix="/api/screener", tags=["screener"])


@router.get("/setups", response_model=list[SetupOut])
async def list_setups(
    status_filter: str | None = Query(None, alias="status"),
    grade: str | None = Query(None),
    symbol: str | None = Query(None),
    sort: str = Query("detected_session"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """List setups with optional filtering by status, grade, and symbol."""
    query = select(SetupRecord)

    if status_filter:
        query = query.where(SetupRecord.status == status_filter)
    if grade:
        query = query.where(SetupRecord.grade == grade)
    if symbol:
        query = query.where(SetupRecord.symbol == symbol.upper())

    # Sort direction
    sort_column = getattr(SetupRecord, sort, SetupRecord.detected_session)
    query = query.order_by(sort_column.desc()).offset(offset).limit(limit)

    result = await db.execute(query)
    return result.scalars().all()


@router.get("/setups/{setup_id}", response_model=SetupOut)
async def get_setup(
    setup_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Get a single setup by ID."""
    result = await db.execute(
        select(SetupRecord).where(SetupRecord.id == setup_id)
    )
    setup = result.scalar_one_or_none()
    if setup is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Setup not found")
    return setup


@router.post("/scan", response_model=ScanResult, status_code=status.HTTP_201_CREATED)
async def trigger_scan(
    body: ScanRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Run the Wyckoff scanner on stored bars for the given session.

    Loads daily bars from the database, runs the detector on each symbol,
    and persists any setups that had events confirmed on the requested session.
    """
    session = body.session

    # Build the query for bars up through the requested session
    bar_query = select(DailyBar).where(DailyBar.session <= session)
    if body.symbols:
        normalized = [s.upper() for s in body.symbols]
        bar_query = bar_query.where(DailyBar.symbol.in_(normalized))
    bar_query = bar_query.order_by(DailyBar.symbol, DailyBar.session)

    result = await db.execute(bar_query)
    rows = result.scalars().all()

    # Group bars by symbol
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

    created: list[SetupRecord] = []
    config = DetectorConfig()

    for symbol, bars in sorted(series.items()):
        if not bars or bars[-1].session != session:
            continue

        setups = run_scan(bars, config, symbol=symbol)
        for setup in setups:
            # Only persist setups that had events confirmed on this session
            if not any(event.confirmed_date == session for event in setup.events):
                continue

            # Calculate levels and grade for triggered setups
            levels_dict: dict = {}
            grade_str: str | None = None
            alert_eligible = False
            checks_list: list[dict] | None = None

            if setup.trigger_date is not None and setup.spring_low is not None:
                try:
                    levels = calculate_levels(
                        setup.entry,
                        setup.spring_low,
                        setup.trigger_atr,
                        setup.range_low,
                        setup.range_high,
                    )
                    levels_dict = asdict(levels)

                    events_set = {event.kind for event in setup.events}
                    grade_result = grade_setup(GradeInputs(
                        structure=(
                            {"selling_climax", "automatic_rally", "secondary_test", "range_confirmed"}
                            <= events_set
                        ),
                        spring_quality=(
                            setup.spring_type == 3
                            or (setup.spring_type == 2 and "test" in events_set)
                        ),
                        reward_to_risk=levels.tp1_r,
                    ))
                    grade_str = grade_result.grade
                    alert_eligible = grade_result.alert_eligible
                    checks_list = [asdict(c) for c in grade_result.checks]
                except ValueError:
                    pass

            events_serialized = [
                {
                    "kind": e.kind,
                    "date": e.date.isoformat(),
                    "confirmed_date": e.confirmed_date.isoformat(),
                    "price": e.price,
                }
                for e in setup.events
            ]

            record = SetupRecord(
                symbol=setup.symbol,
                direction=setup.direction,
                status=setup.status,
                spring_type=setup.spring_type,
                grade=grade_str,
                alert_eligible=alert_eligible,
                range_low=setup.range_low or 0,
                range_high=setup.range_high or 0,
                spring_low=setup.spring_low,
                entry=setup.entry or levels_dict.get("entry"),
                stop=levels_dict.get("stop"),
                tp1=levels_dict.get("tp1"),
                tp2=levels_dict.get("tp2"),
                trigger_date=setup.trigger_date,
                rule_version=setup.rule_version,
                events=events_serialized,
                checks=checks_list,
                detected_session=session,
            )
            db.add(record)
            created.append(record)

    await db.flush()
    return ScanResult(session=session, setups_created=len(created), setups=created)
