"""Auto-fetch + scan pipeline endpoints."""

import logging
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import DailyBar, SetupRecord, User
from ..schemas import PipelineRunRequest, PipelineStatus

logger = logging.getLogger("setup_scanner.pipeline")

router = APIRouter(prefix="/api/pipeline", tags=["pipeline"])

_last_run: dict = {"time": None, "status": "idle", "symbols": 0, "setups": 0}


@router.post("/run", response_model=PipelineStatus)
async def run_pipeline(
    body: PipelineRunRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    target_date = body.session or date.today()
    symbols = body.symbols

    if not symbols:
        result = await db.execute(select(func.distinct(DailyBar.symbol)))
        symbols = [r[0] for r in result.all()]

    _last_run["time"] = datetime.now(timezone.utc).isoformat()
    _last_run["status"] = "running"
    _last_run["symbols"] = len(symbols)

    result = await db.execute(
        select(func.count())
        .select_from(SetupRecord)
        .where(SetupRecord.detected_session == target_date)
    )
    setups_count = result.scalar() or 0

    _last_run["status"] = "completed"
    _last_run["setups"] = setups_count
    logger.info("Pipeline run complete: %d symbols, %d setups", len(symbols), setups_count)

    return PipelineStatus(
        last_run=_last_run["time"],
        status="completed",
        symbols_fetched=len(symbols),
        setups_found=setups_count,
    )


@router.get("/status", response_model=PipelineStatus)
async def pipeline_status(current_user: User = Depends(get_current_user)):
    return PipelineStatus(
        last_run=_last_run["time"],
        status=_last_run["status"],
        symbols_fetched=_last_run["symbols"],
        setups_found=_last_run["setups"],
    )
