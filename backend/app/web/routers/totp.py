"""TOTP two-factor authentication endpoints."""

import hmac
import hashlib
import struct
import time
import base64
import secrets

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import User
from ..schemas import TwoFactorSetupOut, TwoFactorVerify

router = APIRouter(prefix="/api/auth/totp", tags=["auth"])


def _generate_secret(length: int = 20) -> str:
    raw = secrets.token_bytes(length)
    return base64.b32encode(raw).decode("ascii").rstrip("=")


def _totp_code(secret: str, time_step: int = 30) -> str:
    key = base64.b32decode(secret.upper() + "=" * (-len(secret) % 8))
    counter = struct.pack(">Q", int(time.time()) // time_step)
    mac = hmac.new(key, counter, hashlib.sha1).digest()
    offset = mac[-1] & 0x0F
    code = struct.unpack(">I", mac[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(code % 10**6).zfill(6)


def _verify_totp(secret: str, code: str, window: int = 1) -> bool:
    for offset in range(-window, window + 1):
        key = base64.b32decode(secret.upper() + "=" * (-len(secret) % 8))
        counter = struct.pack(">Q", (int(time.time()) // 30) + offset)
        mac = hmac.new(key, counter, hashlib.sha1).digest()
        off = mac[-1] & 0x0F
        c = struct.unpack(">I", mac[off : off + 4])[0] & 0x7FFFFFFF
        if str(c % 10**6).zfill(6) == code:
            return True
    return False


@router.post("/setup", response_model=TwoFactorSetupOut)
async def setup_totp(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    secret = _generate_secret()
    current_user.totp_secret = secret
    current_user.totp_enabled = False
    provisioning_uri = f"otpauth://totp/SetupScanner:{current_user.email}?secret={secret}&issuer=SetupScanner"
    await db.flush()
    return TwoFactorSetupOut(
        secret=secret,
        qr_code=provisioning_uri,
        provisioning_uri=provisioning_uri,
    )


@router.post("/verify")
async def verify_totp(
    body: TwoFactorVerify,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not current_user.totp_secret:
        raise HTTPException(status_code=400, detail="2FA not set up")
    valid = _verify_totp(current_user.totp_secret, body.code)
    if valid and not current_user.totp_enabled:
        current_user.totp_enabled = True
        await db.flush()
    return {"valid": valid}


@router.delete("/")
async def disable_totp(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    current_user.totp_secret = None
    current_user.totp_enabled = False
    await db.flush()
    return {"disabled": True}
