"""Chart annotation endpoints: persist drawing tools to database."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import ChartAnnotation, User
from ..schemas import AnnotationCreate, AnnotationOut

router = APIRouter(prefix="/api/annotations", tags=["annotations"])


@router.get("/{symbol}", response_model=list[AnnotationOut])
async def list_annotations(
    symbol: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return all annotations for the current user and symbol."""
    result = await db.execute(
        select(ChartAnnotation)
        .where(
            ChartAnnotation.user_id == current_user.id,
            ChartAnnotation.symbol == symbol.upper(),
        )
        .order_by(ChartAnnotation.created_at.asc())
    )
    return result.scalars().all()


@router.post("/{symbol}", response_model=AnnotationOut, status_code=status.HTTP_201_CREATED)
async def create_annotation(
    symbol: str,
    body: AnnotationCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a new chart annotation."""
    annotation = ChartAnnotation(
        user_id=current_user.id,
        symbol=symbol.upper(),
        drawing_type=body.drawing_type,
        points=body.points,
        color=body.color,
    )
    db.add(annotation)
    await db.flush()
    return annotation


@router.delete("/{annotation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_annotation(
    annotation_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete a single annotation."""
    result = await db.execute(
        select(ChartAnnotation).where(
            ChartAnnotation.id == annotation_id,
            ChartAnnotation.user_id == current_user.id,
        )
    )
    annotation = result.scalar_one_or_none()
    if annotation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Annotation not found")
    await db.delete(annotation)
    await db.flush()


@router.delete("/{symbol}/all", status_code=status.HTTP_204_NO_CONTENT)
async def delete_all_annotations(
    symbol: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete all annotations for a symbol."""
    await db.execute(
        delete(ChartAnnotation).where(
            ChartAnnotation.user_id == current_user.id,
            ChartAnnotation.symbol == symbol.upper(),
        )
    )
    await db.flush()
