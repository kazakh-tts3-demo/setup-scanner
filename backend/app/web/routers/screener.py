"""Screener endpoints: list setups, trigger a scan, and get setup detail."""

from __future__ import annotations

import uuid
from dataclasses import asdict
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.market_data.models import Bar as MarketBar
from app.scanner import DetectorConfig, ShortDetectorConfig, scan as run_scan, scan_short as run_short_scan
from app.strategy.levels import calculate_levels, calculate_short_levels
from app.strategy.grading import GradeInputs, grade_setup

from ..config import settings
from ..deps import get_current_user, get_db
from ..models import DailyBar, ScreenerPreset, SetupRecord, User
from ..scheduler import get_scheduler
from ..schemas import BulkIds, PositionSize, PresetCreate, PresetOut, ScanRequest, ScanResult, ScheduleInfo, SetupOut

router = APIRouter(prefix="/api/screener", tags=["screener"])


@router.get("/setups", summary="List detected Wyckoff setups", response_model=list[SetupOut])
async def list_setups(
    response: Response,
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

    # Count total before pagination
    count_result = await db.execute(select(func.count()).select_from(query.subquery()))
    total = count_result.scalar()
    response.headers["X-Total-Count"] = str(total)
    response.headers["Access-Control-Expose-Headers"] = "X-Total-Count"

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


@router.post("/scan", summary="Run Wyckoff pattern scanner", response_model=ScanResult, status_code=status.HTTP_201_CREATED)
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
    if body.config:
        long_config = DetectorConfig(
            lookback=body.config.lookback,
            volume_factor=body.config.volume_factor,
        )
        short_config = ShortDetectorConfig(
            lookback=body.config.lookback,
            volume_factor=body.config.volume_factor,
        )
    else:
        long_config = DetectorConfig()
        short_config = ShortDetectorConfig()

    for symbol, bars in sorted(series.items()):
        if not bars or bars[-1].session != session:
            continue

        all_setups = run_scan(bars, long_config, symbol=symbol)
        all_setups.extend(run_short_scan(bars, short_config, symbol=symbol))

        for setup in all_setups:
            # Only persist setups that had events confirmed on this session
            if not any(event.confirmed_date == session for event in setup.events):
                continue

            # Calculate levels and grade for triggered setups
            levels_dict: dict = {}
            grade_str: str | None = None
            alert_eligible = False
            checks_list: list[dict] | None = None

            if setup.direction == "long" and setup.trigger_date is not None and setup.spring_low is not None:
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

            elif setup.direction == "short" and setup.trigger_date is not None and setup.spring_high is not None:
                try:
                    levels = calculate_short_levels(
                        setup.entry,
                        setup.spring_high,
                        setup.trigger_atr,
                        setup.range_low,
                        setup.range_high,
                    )
                    levels_dict = asdict(levels)

                    events_set = {event.kind for event in setup.events}
                    grade_result = grade_setup(GradeInputs(
                        structure=(
                            {"buying_climax", "automatic_reaction", "secondary_test", "range_confirmed"}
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
                spring_high=setup.spring_high,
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


@router.get("/schedule", response_model=ScheduleInfo)
async def get_schedule(
    _user: User = Depends(get_current_user),
):
    """Return the current scan schedule status."""
    scheduler = get_scheduler()
    cron_str = (
        f"{settings.scan_cron_minute} {settings.scan_cron_hour} * * mon-fri "
        f"({settings.scan_cron_timezone})"
    )

    if scheduler is None or not settings.scan_schedule_enabled:
        return ScheduleInfo(enabled=False, next_run=None, cron=cron_str)

    job = scheduler.get_job("daily_scan")
    next_run: str | None = None
    if job and job.next_run_time:
        next_run = job.next_run_time.isoformat()

    return ScheduleInfo(enabled=True, next_run=next_run, cron=cron_str)


@router.get("/position-size", summary="Calculate position size from risk", response_model=PositionSize)
async def position_size(
    entry: float = Query(..., gt=0),
    stop: float = Query(..., gt=0),
    account_size: float | None = Query(None, gt=0),
    risk_percent: float | None = Query(None, gt=0, le=100),
    current_user: User = Depends(get_current_user),
):
    """Calculate position size based on account risk parameters."""
    acct = account_size if account_size is not None else current_user.account_size
    risk_pct = risk_percent if risk_percent is not None else current_user.risk_percent
    risk_dollars = acct * (risk_pct / 100)
    risk_per_share = abs(entry - stop)
    if risk_per_share == 0:
        raise HTTPException(status_code=400, detail="Entry and stop cannot be equal")
    import math
    shares = math.floor(risk_dollars / risk_per_share)
    return PositionSize(
        shares=shares,
        risk_dollars=round(risk_dollars, 2),
        position_value=round(shares * entry, 2),
        risk_per_share=round(risk_per_share, 4),
    )


@router.post("/setups/bulk-delete", status_code=status.HTTP_204_NO_CONTENT)
async def bulk_delete_setups(
    body: BulkIds,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Delete multiple setups by ID."""
    from sqlalchemy import delete
    await db.execute(
        delete(SetupRecord).where(SetupRecord.id.in_(body.ids))
    )
    await db.flush()


@router.post("/setups/bulk-archive", status_code=status.HTTP_204_NO_CONTENT)
async def bulk_archive_setups(
    body: BulkIds,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Archive multiple setups by setting status to 'archived'."""
    from sqlalchemy import update
    await db.execute(
        update(SetupRecord)
        .where(SetupRecord.id.in_(body.ids))
        .values(status="archived")
    )
    await db.flush()


@router.get("/presets", response_model=list[PresetOut])
async def list_presets(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(ScreenerPreset)
        .where(ScreenerPreset.user_id == current_user.id)
        .order_by(ScreenerPreset.created_at.desc())
    )
    return result.scalars().all()


@router.post("/presets", response_model=PresetOut, status_code=status.HTTP_201_CREATED)
async def create_preset(
    body: PresetCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    preset = ScreenerPreset(
        user_id=current_user.id,
        name=body.name,
        filters=body.filters,
    )
    db.add(preset)
    await db.flush()
    await db.refresh(preset)
    return preset


@router.delete("/presets/{preset_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_preset(
    preset_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(ScreenerPreset).where(
            ScreenerPreset.id == preset_id,
            ScreenerPreset.user_id == current_user.id,
        )
    )
    preset = result.scalar_one_or_none()
    if not preset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    await db.delete(preset)
    await db.flush()
