"""Reference data endpoints: manage symbol-to-benchmark/sector mappings."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import ReferenceMapping, User
from ..schemas import ReferenceMappingOut, ReferenceMappingUpdate

router = APIRouter(prefix="/api/reference", tags=["reference"])


@router.get("", response_model=list[ReferenceMappingOut])
async def list_references(
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """List all reference mappings ordered by symbol."""
    result = await db.execute(
        select(ReferenceMapping).order_by(ReferenceMapping.symbol)
    )
    return result.scalars().all()


@router.get("/{symbol}", response_model=ReferenceMappingOut)
async def get_reference(
    symbol: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Get the reference mapping for a single symbol."""
    result = await db.execute(
        select(ReferenceMapping).where(ReferenceMapping.symbol == symbol.upper())
    )
    mapping = result.scalar_one_or_none()
    if mapping is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No reference mapping for {symbol.upper()}",
        )
    return mapping


@router.put("/{symbol}", response_model=ReferenceMappingOut)
async def upsert_reference(
    symbol: str,
    body: ReferenceMappingUpdate,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Create or update the reference mapping for a symbol."""
    normalized = symbol.upper()
    result = await db.execute(
        select(ReferenceMapping).where(ReferenceMapping.symbol == normalized)
    )
    mapping = result.scalar_one_or_none()

    if mapping is None:
        mapping = ReferenceMapping(symbol=normalized)
        db.add(mapping)

    update_data = body.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(mapping, field, value)

    await db.flush()
    return mapping


@router.delete("/{symbol}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_reference(
    symbol: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Delete the reference mapping for a symbol."""
    result = await db.execute(
        select(ReferenceMapping).where(ReferenceMapping.symbol == symbol.upper())
    )
    mapping = result.scalar_one_or_none()
    if mapping is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No reference mapping for {symbol.upper()}",
        )
    await db.delete(mapping)
    await db.flush()
