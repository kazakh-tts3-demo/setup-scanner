"""Authentication endpoints: register, login, refresh, and settings."""

import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import create_access_token, hash_password, verify_password
from ..deps import get_current_user, get_db
from ..limiter import limiter
from ..models import User
from ..schemas import (
    AuthLogin,
    AuthRegister,
    AuthToken,
    PasswordChange,
    UserOut,
    UserSettingsUpdate,
)

logger = logging.getLogger("setup_scanner.auth")

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=AuthToken, status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
async def register(request: Request, body: AuthRegister, db: AsyncSession = Depends(get_db)):
    """Create a new user account and return a JWT."""
    result = await db.execute(select(User).where(User.email == body.email))
    if result.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )

    user = User(
        email=body.email,
        hashed_password=hash_password(body.password),
    )
    db.add(user)
    await db.flush()

    token = create_access_token(str(user.id))
    logger.info("User registered: %s", body.email)
    return AuthToken(access_token=token)


@router.post("/login", response_model=AuthToken)
@limiter.limit("10/minute")
async def login(request: Request, body: AuthLogin, db: AsyncSession = Depends(get_db)):
    """Authenticate with email + password and return a JWT."""
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalar_one_or_none()
    if user is None or not verify_password(body.password, user.hashed_password):
        logger.warning("Login failed: %s", body.email)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    token = create_access_token(str(user.id))
    logger.info("Login success: %s", body.email)
    return AuthToken(access_token=token)


@router.get("/me", response_model=UserOut)
async def me(current_user: User = Depends(get_current_user)):
    """Return the current authenticated user."""
    return current_user


@router.put("/settings", response_model=UserOut)
async def update_settings(
    body: UserSettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update account_size and/or risk_percent for the current user."""
    if body.account_size is not None:
        current_user.account_size = body.account_size
    if body.risk_percent is not None:
        current_user.risk_percent = body.risk_percent
    await db.flush()
    return current_user


@router.put("/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    body: PasswordChange,
    current_user: User = Depends(get_current_user),
):
    """Verify current password and set a new one."""
    if not verify_password(body.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect",
        )
    current_user.hashed_password = hash_password(body.new_password)


@router.post("/refresh", response_model=AuthToken)
async def refresh_token(
    current_user: User = Depends(get_current_user),
):
    """Issue a new JWT with a refreshed expiry for the current user."""
    token = create_access_token(str(current_user.id))
    return AuthToken(access_token=token)
