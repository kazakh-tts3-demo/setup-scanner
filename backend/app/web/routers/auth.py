"""Authentication endpoints: register, login, refresh, and settings."""

import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import create_access_token, hash_password, verify_password
from ..audit import log_action
from ..deps import get_current_user, get_db
from ..limiter import limiter
from ..models import User, UserSession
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


def _create_session_record(db, user_id, jti, request):
    session = UserSession(
        user_id=user_id,
        token_jti=jti,
        ip_address=request.client.host if request.client else None,
        user_agent=(request.headers.get("user-agent") or "")[:512],
    )
    db.add(session)


@router.post("/register", summary="Create a new account", response_model=AuthToken, status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
async def register(request: Request, body: AuthRegister, db: AsyncSession = Depends(get_db)):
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

    jti = str(uuid.uuid4())
    token = create_access_token(str(user.id), extra={"jti": jti})
    _create_session_record(db, user.id, jti, request)
    await log_action(db, user.id, "register", "user", ip_address=request.client.host if request.client else None)
    logger.info("User registered: %s", body.email)
    return AuthToken(access_token=token)


@router.post("/login", summary="Authenticate and get access token", response_model=AuthToken)
@limiter.limit("10/minute")
async def login(request: Request, body: AuthLogin, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalar_one_or_none()
    if user is None or not verify_password(body.password, user.hashed_password):
        logger.warning("Login failed: %s", body.email)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if user.totp_enabled and user.totp_secret:
        return {"requires_2fa": True, "temp_token": create_access_token(str(user.id), extra={"2fa_pending": True})}

    jti = str(uuid.uuid4())
    token = create_access_token(str(user.id), extra={"jti": jti})
    _create_session_record(db, user.id, jti, request)
    await log_action(db, user.id, "login", "user", ip_address=request.client.host if request.client else None)
    logger.info("Login success: %s", body.email)
    return AuthToken(access_token=token)


@router.post("/verify-2fa", response_model=AuthToken)
async def verify_2fa_login(
    request: Request,
    body: dict,
    db: AsyncSession = Depends(get_db),
):
    from ..routers.totp import _verify_totp
    from jose import jwt, JWTError
    from ..config import settings

    temp_token = body.get("temp_token", "")
    code = body.get("code", "")

    try:
        payload = jwt.decode(temp_token, settings.secret_key, algorithms=[settings.jwt_algorithm])
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")

    if not payload.get("2fa_pending"):
        raise HTTPException(status_code=400, detail="Not a 2FA token")

    user_id = payload.get("sub")
    result = await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
    user = result.scalar_one_or_none()
    if not user or not user.totp_secret:
        raise HTTPException(status_code=401, detail="Invalid user")

    if not _verify_totp(user.totp_secret, code):
        raise HTTPException(status_code=401, detail="Invalid 2FA code")

    jti = str(uuid.uuid4())
    token = create_access_token(str(user.id), extra={"jti": jti})
    _create_session_record(db, user.id, jti, request)
    await log_action(db, user.id, "login", "user", details={"2fa": True}, ip_address=request.client.host if request.client else None)
    return AuthToken(access_token=token)


@router.get("/me", response_model=UserOut)
async def me(current_user: User = Depends(get_current_user)):
    return current_user


@router.put("/settings", response_model=UserOut)
async def update_settings(
    body: UserSettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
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
    db: AsyncSession = Depends(get_db),
):
    if not verify_password(body.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect",
        )
    current_user.hashed_password = hash_password(body.new_password)
    await log_action(db, current_user.id, "password_change", "user")


@router.post("/refresh", response_model=AuthToken)
async def refresh_token(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    jti = str(uuid.uuid4())
    token = create_access_token(str(current_user.id), extra={"jti": jti})
    _create_session_record(db, current_user.id, jti, request)
    return AuthToken(access_token=token)
