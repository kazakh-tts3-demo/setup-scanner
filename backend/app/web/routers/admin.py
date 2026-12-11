"""Admin endpoints: user management, system stats."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import DailyBar, JournalEntry, SetupRecord, User
from ..schemas import ActiveUpdate, AdminUserOut, RoleUpdate, SystemStats

router = APIRouter(prefix="/api/admin", tags=["admin"])


async def require_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )
    return current_user


@router.get("/users", response_model=list[AdminUserOut])
async def list_users(
    db: AsyncSession = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    result = await db.execute(
        select(User).order_by(User.created_at.desc())
    )
    return result.scalars().all()


@router.put("/users/{user_id}/role", response_model=AdminUserOut)
async def update_role(
    user_id: uuid.UUID,
    body: RoleUpdate,
    db: AsyncSession = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    user.role = body.role
    await db.flush()
    await db.refresh(user)
    return user


@router.put("/users/{user_id}/active", response_model=AdminUserOut)
async def update_active(
    user_id: uuid.UUID,
    body: ActiveUpdate,
    db: AsyncSession = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    user.is_active = body.is_active
    await db.flush()
    await db.refresh(user)
    return user


@router.get("/stats", response_model=SystemStats)
async def system_stats(
    db: AsyncSession = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    users = (await db.execute(select(func.count()).select_from(User))).scalar() or 0
    setups = (await db.execute(select(func.count()).select_from(SetupRecord))).scalar() or 0
    trades = (await db.execute(select(func.count()).select_from(JournalEntry))).scalar() or 0
    bars = (await db.execute(select(func.count()).select_from(DailyBar))).scalar() or 0

    return SystemStats(
        total_users=users,
        total_setups=setups,
        total_trades=trades,
        total_bars=bars,
    )
