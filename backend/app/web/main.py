"""FastAPI application entry point with CORS, lifespan, and router registration."""

import logging
import time
from contextlib import asynccontextmanager
from collections.abc import AsyncGenerator

from fastapi import FastAPI, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from slowapi.errors import RateLimitExceeded
from slowapi import _rate_limit_exceeded_handler
from sqlalchemy import text

from .config import settings
from .database import engine
from .limiter import limiter
from .models import Base
from .routers import admin, alerts, annotations, attribution, audit, auth, backtest, calendar, chart, correlation, dashboard, data, data_quality, earnings, econ_calendar, export, goals, journal, news, notes, notifications, pipeline, price_alerts, reference, risk, screener, sector, seed, sessions, totp, watchlist
from .scheduler import setup_scheduler, shutdown_scheduler
from .ws import manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
)
logger = logging.getLogger("setup_scanner")


async def _apply_column_migrations(conn) -> None:
    """Add columns that may be missing from existing tables.

    SQLAlchemy's create_all only creates missing *tables*, not missing columns.
    This runs idempotent ALTER TABLE ... ADD COLUMN IF NOT EXISTS statements
    for any columns added after the initial schema was deployed.
    """
    migrations = [
        "ALTER TABLE setup_records ADD COLUMN IF NOT EXISTS spring_high DOUBLE PRECISION",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret VARCHAR(256)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN DEFAULT FALSE",
        # Performance indexes
        "CREATE INDEX IF NOT EXISTS ix_setup_records_status ON setup_records(status)",
        "CREATE INDEX IF NOT EXISTS ix_setup_records_symbol ON setup_records(symbol)",
        "CREATE INDEX IF NOT EXISTS ix_setup_records_grade ON setup_records(grade)",
        "CREATE INDEX IF NOT EXISTS ix_journal_entries_user_status ON journal_entries(user_id, status)",
        "CREATE INDEX IF NOT EXISTS ix_journal_entries_user_symbol ON journal_entries(user_id, symbol)",
        "CREATE INDEX IF NOT EXISTS ix_audit_logs_user_created ON audit_logs(user_id, created_at DESC)",
        "CREATE INDEX IF NOT EXISTS ix_price_alerts_user_triggered ON price_alerts(user_id, triggered)",
        "CREATE INDEX IF NOT EXISTS ix_daily_bars_symbol_session ON daily_bars(symbol, session)",
        # v2 columns
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE",
        "ALTER TABLE journal_entries ADD COLUMN IF NOT EXISTS screenshots JSONB",
    ]
    for sql in migrations:
        await conn.execute(text(sql))


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Create database tables on startup, dispose engine on shutdown."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await _apply_column_migrations(conn)
    if settings.scan_schedule_enabled:
        setup_scheduler(app)
    logger.info("Application started")
    yield
    logger.info("Application shutting down")
    if settings.scan_schedule_enabled:
        shutdown_scheduler()
    await engine.dispose()


app = FastAPI(
    title="Setup Scanner API",
    description=(
        "Wyckoff Pattern Detection & Trading Journal API.\n\n"
        "Detects accumulation springs and distribution upthrusts, grades setups (A+ to C), "
        "manages a trading journal with performance analytics, and provides portfolio risk analysis.\n\n"
        "**Key features:** Pattern scanning, trade journaling, equity curves, position sizing, "
        "price alerts, correlation matrix, multi-chart views, 2FA authentication."
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Rate limiter
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# CORS -- allow the Vite dev server and any configured origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def log_requests(request: Request, call_next) -> Response:  # type: ignore[no-untyped-def]
    start = time.time()
    response = await call_next(request)
    duration = round((time.time() - start) * 1000)
    logger.info("%s %s %s %dms", request.method, request.url.path, response.status_code, duration)
    return response


# Register routers
app.include_router(auth.router)
app.include_router(data.router)
app.include_router(screener.router)
app.include_router(chart.router)
app.include_router(journal.router)
app.include_router(sector.router)
app.include_router(watchlist.router)
app.include_router(backtest.router)
app.include_router(news.router)
app.include_router(earnings.router)
app.include_router(alerts.router)
app.include_router(dashboard.router)
app.include_router(reference.router)
app.include_router(export.router)
app.include_router(annotations.router)
app.include_router(risk.router)
app.include_router(sessions.router)
app.include_router(audit.router)
app.include_router(price_alerts.router)
app.include_router(pipeline.router)
app.include_router(calendar.router)
app.include_router(attribution.router)
app.include_router(correlation.router)
app.include_router(data_quality.router)
app.include_router(totp.router)
app.include_router(seed.router)
app.include_router(notifications.router)
app.include_router(notes.router)
app.include_router(goals.router)
app.include_router(econ_calendar.router)
app.include_router(admin.router)


@app.get("/api/health")
async def health():
    """Simple liveness probe."""
    return {"status": "ok"}


@app.websocket("/ws/prices")
async def price_feed(websocket: WebSocket):
    """WebSocket endpoint for real-time price/data update broadcasting."""
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()  # keepalive
    except WebSocketDisconnect:
        manager.disconnect(websocket)
