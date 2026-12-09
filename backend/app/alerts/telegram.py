"""Format shared scanner alerts and deliver them through the Telegram Bot API."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from http.client import HTTPException
from math import isfinite
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from backend.app.strategy import TradeLevels


@dataclass(frozen=True)
class AlertMessage:
    event: str
    symbol: str
    direction: str
    grade: str | None
    levels: TradeLevels
    chart_url: str


def format_alert(alert: AlertMessage) -> str:
    levels = alert.levels
    event = alert.event.replace("_", " ").capitalize()
    return "\n".join((
        f"{alert.symbol} · {alert.direction.upper()} · {event}",
        f"Grade: {alert.grade or 'Ungraded'}",
        f"Entry: {levels.entry:.10g}",
        f"Stop: {levels.stop:.10g}",
        f"TP1: {levels.tp1:.10g} ({levels.tp1_r:.2f}R)",
        f"TP2: {levels.tp2:.10g} ({levels.tp2_r:.2f}R)",
        f"Chart: {alert.chart_url}",
        "Not investment advice.",
    ))


class TelegramError(RuntimeError):
    """Carry the delivery certainty callers need when deciding how to retry."""

    def __init__(
        self,
        message: str,
        *,
        retryable: bool = False,
        ambiguous: bool = False,
        retry_after: int | None = None,
    ) -> None:
        super().__init__(message)
        self.retryable = retryable
        self.ambiguous = ambiguous
        self.retry_after = retry_after


class TelegramClient:
    def __init__(self, token: str, *, open_url=urlopen, timeout: float = 10) -> None:
        if re.fullmatch(r"[A-Za-z0-9:_-]+", token) is None:
            raise ValueError("Invalid Telegram bot token")
        if not isfinite(timeout) or timeout <= 0:
            raise ValueError("Telegram request timeout must be positive and finite")
        self._url = f"https://api.telegram.org/bot{token}/sendMessage"
        self._open_url = open_url
        self._timeout = timeout

    def send(self, chat_id: str | int, message: str) -> int:
        if not message or len(message) > 4096:
            raise ValueError("Telegram message must contain 1 to 4096 characters")
        request = Request(
            self._url,
            data=json.dumps({"chat_id": chat_id, "text": message}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with self._open_url(request, timeout=self._timeout) as response:
                body = response.read()
        except HTTPError as error:
            with error:
                try:
                    data = _json_object(error.read())
                except (OSError, HTTPException):
                    data = {}
            raise _api_error(error.code, data) from None
        except (OSError, HTTPException):
            # A disruption can happen after Telegram has accepted the message.
            raise TelegramError("Telegram connection interrupted", ambiguous=True) from None

        data = _json_object(body)
        if data.get("ok") is False and type(data.get("error_code")) is int:
            raise _api_error(data["error_code"], data)
        result = data.get("result")
        if data.get("ok") is True and isinstance(result, dict):
            message_id = result.get("message_id")
            if type(message_id) is int and message_id >= 0:
                return message_id
        raise TelegramError("Telegram returned an unreadable response", ambiguous=True)


def _json_object(body: bytes) -> dict:
    try:
        data = json.loads(body)
    except (UnicodeError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _api_error(status: int, data: dict) -> TelegramError:
    if status == 429:
        parameters = data.get("parameters")
        retry_after = parameters.get("retry_after") if isinstance(parameters, dict) else None
        return TelegramError(
            "Telegram rate limit reached",
            retryable=True,
            retry_after=retry_after if type(retry_after) is int and retry_after >= 0 else None,
        )
    if status == 408 or status >= 500:
        return TelegramError(f"Telegram returned HTTP {status}", ambiguous=True)
    return TelegramError(f"Telegram rejected the message with status {status}")
