"""P&L goal tracker endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import JournalEntry, PnlGoal, User
from ..schemas import GoalCreate, GoalOut, GoalProgress

router = APIRouter(prefix="/api/goals", tags=["goals"])


@router.get("", response_model=list[GoalOut])
async def list_goals(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(PnlGoal)
        .where(PnlGoal.user_id == current_user.id)
        .order_by(PnlGoal.year.desc(), PnlGoal.month.desc().nullslast())
    )
    return result.scalars().all()


@router.get("/progress", response_model=list[GoalProgress])
async def goal_progress(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    goals_result = await db.execute(
        select(PnlGoal).where(PnlGoal.user_id == current_user.id)
    )
    goals = goals_result.scalars().all()

    trades_result = await db.execute(
        select(JournalEntry).where(
            JournalEntry.user_id == current_user.id,
            JournalEntry.status == "closed",
        )
    )
    trades = trades_result.scalars().all()

    progress_list: list[GoalProgress] = []
    for goal in goals:
        filtered = []
        for t in trades:
            if t.closed_at is None:
                continue
            if goal.period == "yearly" and t.closed_at.year == goal.year:
                filtered.append(t)
            elif goal.period == "monthly" and t.closed_at.year == goal.year and t.closed_at.month == goal.month:
                filtered.append(t)

        actual_pnl = sum(t.pnl or 0 for t in filtered)
        actual_trades = len(filtered)
        wins = sum(1 for t in filtered if (t.pnl or 0) > 0)
        actual_win_rate = round(wins / actual_trades * 100, 2) if actual_trades > 0 else None
        pnl_progress = round(actual_pnl / goal.target_pnl * 100, 2) if goal.target_pnl != 0 else None

        progress_list.append(GoalProgress(
            id=goal.id,
            period=goal.period,
            year=goal.year,
            month=goal.month,
            target_pnl=goal.target_pnl,
            target_trades=goal.target_trades,
            target_win_rate=goal.target_win_rate,
            created_at=goal.created_at,
            actual_pnl=round(actual_pnl, 2),
            actual_trades=actual_trades,
            actual_win_rate=actual_win_rate,
            pnl_progress_pct=pnl_progress,
        ))

    return progress_list


@router.post("", response_model=GoalOut, status_code=status.HTTP_201_CREATED)
async def create_goal(
    body: GoalCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Upsert: check if goal already exists for this period
    result = await db.execute(
        select(PnlGoal).where(
            PnlGoal.user_id == current_user.id,
            PnlGoal.period == body.period,
            PnlGoal.year == body.year,
            PnlGoal.month == body.month,
        )
    )
    existing = result.scalar_one_or_none()
    if existing:
        existing.target_pnl = body.target_pnl
        existing.target_trades = body.target_trades
        existing.target_win_rate = body.target_win_rate
        await db.flush()
        await db.refresh(existing)
        return existing

    goal = PnlGoal(
        user_id=current_user.id,
        period=body.period,
        year=body.year,
        month=body.month,
        target_pnl=body.target_pnl,
        target_trades=body.target_trades,
        target_win_rate=body.target_win_rate,
    )
    db.add(goal)
    await db.flush()
    await db.refresh(goal)
    return goal


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_goal(
    goal_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(PnlGoal).where(
            PnlGoal.id == goal_id,
            PnlGoal.user_id == current_user.id,
        )
    )
    goal = result.scalar_one_or_none()
    if not goal:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    await db.delete(goal)
    await db.flush()
