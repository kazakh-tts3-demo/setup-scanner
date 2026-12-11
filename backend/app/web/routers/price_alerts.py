"""Price alert CRUD endpoints."""

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import DailyBar, PriceAlert, User
from ..notify import create_notification
from ..schemas import PriceAlertCreate, PriceAlertOut

router = APIRouter(prefix="/api/price-alerts", tags=["price-alerts"])


@router.get("", response_model=list[PriceAlertOut])
async def list_price_alerts(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(PriceAlert)
        .where(PriceAlert.user_id == current_user.id)
        .order_by(PriceAlert.created_at.desc())
    )
    return result.scalars().all()


@router.post("", response_model=PriceAlertOut, status_code=status.HTTP_201_CREATED)
async def create_price_alert(
    body: PriceAlertCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    alert = PriceAlert(
        user_id=current_user.id,
        symbol=body.symbol.upper(),
        condition=body.condition,
        target_price=body.target_price,
    )
    db.add(alert)
    await db.flush()
    await db.refresh(alert)
    return alert


@router.delete("/{alert_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_price_alert(
    alert_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(PriceAlert).where(
            PriceAlert.id == alert_id,
            PriceAlert.user_id == current_user.id,
        )
    )
    alert = result.scalar_one_or_none()
    if not alert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found")
    await db.delete(alert)
    await db.flush()


@router.get("/check")
async def check_alerts(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(PriceAlert).where(
            PriceAlert.user_id == current_user.id,
            PriceAlert.triggered == False,
        )
    )
    alerts = result.scalars().all()
    triggered_count = 0

    for alert in alerts:
        bar_result = await db.execute(
            select(DailyBar)
            .where(DailyBar.symbol == alert.symbol)
            .order_by(DailyBar.session.desc())
            .limit(1)
        )
        bar = bar_result.scalar_one_or_none()
        if not bar:
            continue

        hit = False
        if alert.condition == "above" and bar.close >= alert.target_price:
            hit = True
        elif alert.condition == "below" and bar.close <= alert.target_price:
            hit = True

        if hit:
            alert.triggered = True
            alert.triggered_at = datetime.now(timezone.utc)
            triggered_count += 1
            await create_notification(
                db, current_user.id,
                title=f"Price Alert: {alert.symbol}",
                message=f"{alert.symbol} is now {alert.condition} ${alert.target_price:.2f} (last: ${bar.close:.2f})",
                category="alert",
                link=f"/chart/{alert.symbol}",
            )

    await db.flush()
    return {"checked": len(alerts), "triggered": triggered_count}
