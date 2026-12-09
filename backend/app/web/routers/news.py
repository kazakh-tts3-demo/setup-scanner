"""News feed endpoints: fetch recent headlines for a given symbol."""

from __future__ import annotations

import logging
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

import httpx
from fastapi import APIRouter, Depends, HTTPException, status

from ..deps import get_current_user
from ..models import User
from ..schemas import NewsItem

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/news", tags=["news"])

# In-memory cache: symbol -> (timestamp, list[NewsItem])
_cache: dict[str, tuple[float, list[NewsItem]]] = {}
_CACHE_TTL = 15 * 60  # 15 minutes

YAHOO_RSS_URL = "https://feeds.finance.yahoo.com/rss/2.0/headline?s={symbol}&region=US&lang=en-US"


async def _fetch_news(symbol: str) -> list[NewsItem]:
    """Fetch and parse Yahoo Finance RSS headlines for a symbol."""
    now = time.monotonic()

    # Check cache
    if symbol in _cache:
        cached_at, cached_items = _cache[symbol]
        if now - cached_at < _CACHE_TTL:
            return cached_items

    url = YAHOO_RSS_URL.format(symbol=symbol)
    items: list[NewsItem] = []

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(url)
            response.raise_for_status()

        root = ET.fromstring(response.text)
        channel = root.find("channel")
        if channel is None:
            _cache[symbol] = (now, [])
            return []

        for item in channel.findall("item")[:20]:
            headline = item.findtext("title", "").strip()
            link = item.findtext("link", "").strip()
            pub_date = item.findtext("pubDate", "").strip()
            source = item.findtext("source", "Yahoo Finance").strip()

            if not headline:
                continue

            # Try to parse the date into ISO format
            published_at = pub_date
            try:
                dt = datetime.strptime(pub_date, "%a, %d %b %Y %H:%M:%S %z")
                published_at = dt.isoformat()
            except (ValueError, TypeError):
                pass

            items.append(
                NewsItem(
                    headline=headline,
                    source=source,
                    url=link,
                    published_at=published_at,
                )
            )

    except httpx.HTTPError as exc:
        logger.warning("Failed to fetch news for %s: %s", symbol, exc)
    except ET.ParseError as exc:
        logger.warning("Failed to parse RSS for %s: %s", symbol, exc)

    _cache[symbol] = (now, items)
    return items


@router.get("/{symbol}", response_model=list[NewsItem])
async def get_news(
    symbol: str,
    _user: User = Depends(get_current_user),
):
    """Fetch recent news headlines for a symbol from Yahoo Finance RSS."""
    normalized = symbol.upper().strip()
    if not normalized:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Symbol must not be empty",
        )

    items = await _fetch_news(normalized)
    return items
