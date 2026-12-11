"""Economic calendar with major recurring US events."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Query

from ..schemas import EconCalendarResponse, EconEvent

router = APIRouter(prefix="/api/econ-calendar", tags=["econ-calendar"])

# FOMC meeting dates (announcement day)
_FOMC = {
    2025: ["2025-01-29", "2025-03-19", "2025-05-07", "2025-06-18",
           "2025-07-30", "2025-09-17", "2025-11-05", "2025-12-17"],
    2026: ["2026-01-28", "2026-03-18", "2026-05-06", "2026-06-17",
           "2026-07-29", "2026-09-16", "2026-11-04", "2026-12-16"],
    2027: ["2027-01-27", "2027-03-17", "2027-05-05", "2027-06-16",
           "2027-07-28", "2027-09-15", "2027-11-03", "2027-12-15"],
}


def _first_friday(year: int, month: int) -> date:
    d = date(year, month, 1)
    while d.weekday() != 4:
        d = d.replace(day=d.day + 1)
    return d


def _events_for_month(year: int, month: int) -> list[EconEvent]:
    events: list[EconEvent] = []

    # FOMC
    for dt_str in _FOMC.get(year, []):
        dt = date.fromisoformat(dt_str)
        if dt.month == month:
            events.append(EconEvent(
                date=dt_str, name="FOMC Rate Decision",
                importance="high",
                description="Federal Reserve interest rate decision and policy statement",
            ))

    # Jobs Report (first Friday)
    jobs_date = _first_friday(year, month)
    events.append(EconEvent(
        date=jobs_date.isoformat(), name="Nonfarm Payrolls",
        importance="high",
        description="Monthly employment report from the Bureau of Labor Statistics",
    ))

    # CPI (typically around the 10th-14th)
    cpi_day = min(13, 28)
    cpi_date = date(year, month, cpi_day)
    while cpi_date.weekday() >= 5:
        cpi_date = cpi_date.replace(day=cpi_date.day - 1)
    events.append(EconEvent(
        date=cpi_date.isoformat(), name="CPI Report",
        importance="high",
        description="Consumer Price Index — key inflation measure",
    ))

    # PCE (last Friday of month, approximately)
    last_day = 28
    pce_date = date(year, month, last_day)
    while pce_date.weekday() != 4:
        pce_date = pce_date.replace(day=pce_date.day - 1)
    events.append(EconEvent(
        date=pce_date.isoformat(), name="PCE Price Index",
        importance="high",
        description="Personal Consumption Expenditures — Fed's preferred inflation gauge",
    ))

    # Retail Sales (~15th)
    retail_day = 15
    retail_date = date(year, month, retail_day)
    while retail_date.weekday() >= 5:
        retail_date = retail_date.replace(day=retail_date.day + 1)
    events.append(EconEvent(
        date=retail_date.isoformat(), name="Retail Sales",
        importance="medium",
        description="Monthly retail and food services sales data",
    ))

    # GDP (quarterly: Jan, Apr, Jul, Oct)
    if month in (1, 4, 7, 10):
        gdp_day = 26
        gdp_date = date(year, month, gdp_day)
        while gdp_date.weekday() >= 5:
            gdp_date = gdp_date.replace(day=gdp_date.day + 1)
        events.append(EconEvent(
            date=gdp_date.isoformat(), name="GDP Report",
            importance="high",
            description="Quarterly Gross Domestic Product estimate",
        ))

    events.sort(key=lambda e: e.date)
    return events


@router.get("", response_model=EconCalendarResponse)
async def econ_calendar(
    year: int = Query(..., ge=2025, le=2027),
    month: int = Query(..., ge=1, le=12),
):
    return EconCalendarResponse(events=_events_for_month(year, month))
