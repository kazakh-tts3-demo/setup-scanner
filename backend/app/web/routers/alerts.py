"""Alert configuration endpoints: manage Telegram alert settings."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.alerts.telegram import TelegramClient, TelegramError

from ..config import settings
from ..deps import get_current_user, get_db
from ..models import AlertConfig, User
from ..schemas import AlertConfigOut, AlertConfigUpdate

router = APIRouter(prefix="/api/alerts", tags=["alerts"])


@router.get("/config", response_model=AlertConfigOut)
async def get_alert_config(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get the current user's alert configuration, creating one if it doesn't exist."""
    result = await db.execute(
        select(AlertConfig).where(AlertConfig.user_id == current_user.id)
    )
    config = result.scalar_one_or_none()

    if config is None:
        config = AlertConfig(user_id=current_user.id)
        db.add(config)
        await db.flush()

    return config


@router.put("/config", response_model=AlertConfigOut)
async def update_alert_config(
    body: AlertConfigUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update the current user's alert configuration."""
    result = await db.execute(
        select(AlertConfig).where(AlertConfig.user_id == current_user.id)
    )
    config = result.scalar_one_or_none()

    if config is None:
        config = AlertConfig(user_id=current_user.id)
        db.add(config)
        await db.flush()

    update_data = body.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(config, field, value)

    await db.flush()
    return config


@router.post("/test")
async def test_alert(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Send a test Telegram message to verify alert configuration."""
    if not settings.telegram_bot_token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Telegram bot token is not configured on the server",
        )

    result = await db.execute(
        select(AlertConfig).where(AlertConfig.user_id == current_user.id)
    )
    config = result.scalar_one_or_none()

    if config is None or not config.telegram_chat_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Telegram chat ID is not configured. Save your config first.",
        )

    try:
        client = TelegramClient(settings.telegram_bot_token)
        client.send(
            config.telegram_chat_id,
            "Setup Scanner test alert. Your Telegram integration is working!",
        )
    except TelegramError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Telegram delivery failed: {exc}",
        )

    return {"message": "Test alert sent successfully"}
