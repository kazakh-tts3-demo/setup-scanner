"""APScheduler integration for automated daily scanning."""

from __future__ import annotations

import logging
from dataclasses import asdict

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from backend.app.market_data.models import Bar as MarketBar
from backend.app.scanner import DetectorConfig, ShortDetectorConfig, scan as run_scan, scan_short as run_short_scan
from backend.app.strategy.grading import GradeInputs, grade_setup
from backend.app.strategy.levels import calculate_levels, calculate_short_levels

from .config import settings
from .models import DailyBar, SetupRecord

logger = logging.getLogger("setup_scanner.scheduler")

_scheduler: BackgroundScheduler | None = None


def _make_sync_url() -> str:
    """Convert the async database URL to a synchronous one for the background worker."""
    url = settings.database_url
    if url.startswith("postgresql+asyncpg://"):
        return url.replace("postgresql+asyncpg://", "postgresql://", 1)
    return url


def run_daily_scan() -> None:
    """Execute the scanner against all stored daily bars.

    Creates a synchronous SQLAlchemy session to avoid interfering with the
    async FastAPI engine.  Mirrors the scan logic from the screener POST
    endpoint.
    """
    logger.info("Scheduled scan starting")

    sync_engine = create_engine(_make_sync_url(), echo=False, pool_pre_ping=True)
    SyncSession = sessionmaker(bind=sync_engine, expire_on_commit=False)
    session: Session = SyncSession()

    try:
        # Load all bars ordered by symbol then session
        rows = session.execute(
            select(DailyBar).order_by(DailyBar.symbol, DailyBar.session)
        ).scalars().all()

        if not rows:
            logger.info("Scheduled scan: no bars in database, skipping")
            return

        # Group bars by symbol
        series: dict[str, list[MarketBar]] = {}
        latest_session_per_symbol: dict[str, object] = {}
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
            latest_session_per_symbol[row.symbol] = row.session

        long_config = DetectorConfig()
        short_config = ShortDetectorConfig()
        created_count = 0

        for symbol, bars in sorted(series.items()):
            if not bars:
                continue

            scan_session = bars[-1].session
            all_setups = run_scan(bars, long_config, symbol=symbol)
            all_setups.extend(run_short_scan(bars, short_config, symbol=symbol))

            for setup in all_setups:
                if not any(event.confirmed_date == scan_session for event in setup.events):
                    continue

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
                    detected_session=scan_session,
                )
                session.add(record)
                created_count += 1

        session.commit()
        logger.info("Scheduled scan completed: %d setups created", created_count)

    except Exception:
        session.rollback()
        logger.exception("Scheduled scan failed")
    finally:
        session.close()
        sync_engine.dispose()


def setup_scheduler(app: object) -> None:
    """Create and start the APScheduler BackgroundScheduler.

    The scheduler is stored at module level so the screener schedule endpoint
    can inspect it.
    """
    global _scheduler

    _scheduler = BackgroundScheduler()
    _scheduler.add_job(
        run_daily_scan,
        trigger=CronTrigger(
            day_of_week="mon-fri",
            hour=settings.scan_cron_hour,
            minute=settings.scan_cron_minute,
            timezone=settings.scan_cron_timezone,
        ),
        id="daily_scan",
        name="Daily Wyckoff Scanner",
        replace_existing=True,
    )
    _scheduler.start()
    logger.info(
        "Scheduler started: daily scan at %02d:%02d %s (weekdays)",
        settings.scan_cron_hour,
        settings.scan_cron_minute,
        settings.scan_cron_timezone,
    )


def shutdown_scheduler() -> None:
    """Gracefully shut down the scheduler."""
    global _scheduler
    if _scheduler is not None:
        _scheduler.shutdown(wait=False)
        logger.info("Scheduler shut down")
        _scheduler = None


def get_scheduler() -> BackgroundScheduler | None:
    """Return the running scheduler instance (or None if disabled)."""
    return _scheduler
