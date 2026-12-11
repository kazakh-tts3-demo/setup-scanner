"""Per-symbol research notes endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import SymbolNote, User
from ..schemas import NoteOut, NoteUpsert

router = APIRouter(prefix="/api/notes", tags=["notes"])


@router.get("", response_model=list[NoteOut])
async def list_notes(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(SymbolNote)
        .where(SymbolNote.user_id == current_user.id)
        .order_by(SymbolNote.updated_at.desc())
    )
    return result.scalars().all()


@router.get("/{symbol}", response_model=NoteOut)
async def get_note(
    symbol: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(SymbolNote).where(
            SymbolNote.user_id == current_user.id,
            SymbolNote.symbol == symbol.upper(),
        )
    )
    note = result.scalar_one_or_none()
    if not note:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No note for this symbol")
    return note


@router.put("/{symbol}", response_model=NoteOut)
async def upsert_note(
    symbol: str,
    body: NoteUpsert,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    sym = symbol.upper()
    result = await db.execute(
        select(SymbolNote).where(
            SymbolNote.user_id == current_user.id,
            SymbolNote.symbol == sym,
        )
    )
    note = result.scalar_one_or_none()
    if note:
        note.title = body.title
        note.content = body.content
        note.tags = body.tags
    else:
        note = SymbolNote(
            user_id=current_user.id,
            symbol=sym,
            title=body.title,
            content=body.content,
            tags=body.tags,
        )
        db.add(note)
    await db.flush()
    await db.refresh(note)
    return note


@router.delete("/{symbol}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(
    symbol: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(SymbolNote).where(
            SymbolNote.user_id == current_user.id,
            SymbolNote.symbol == symbol.upper(),
        )
    )
    note = result.scalar_one_or_none()
    if not note:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    await db.delete(note)
    await db.flush()
