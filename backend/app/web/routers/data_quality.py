"""Data quality checker endpoints."""

from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import DailyBar, User
from ..schemas import DataQualityIssue, DataQualityReport

router = APIRouter(prefix="/api/data-quality", tags=["data-quality"])


@router.get("", summary="Check data quality across all symbols", response_model=DataQualityReport)
async def check_data_quality(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    sym_result = await db.execute(select(func.distinct(DailyBar.symbol)))
    symbols = [r[0] for r in sym_result.all()]

    bar_count_result = await db.execute(select(func.count()).select_from(DailyBar))
    total_bars = bar_count_result.scalar() or 0

    issues: list[DataQualityIssue] = []

    for sym in symbols:
        result = await db.execute(
            select(DailyBar)
            .where(DailyBar.symbol == sym)
            .order_by(DailyBar.session)
        )
        bars = result.scalars().all()

        if len(bars) < 20:
            issues.append(DataQualityIssue(
                symbol=sym, issue_type="insufficient_data",
                description=f"Only {len(bars)} bars (minimum 20 recommended)",
                severity="high",
            ))
            continue

        seen_dates = set()
        for b in bars:
            if b.session in seen_dates:
                issues.append(DataQualityIssue(
                    symbol=sym, issue_type="duplicate",
                    description=f"Duplicate bar on {b.session}",
                    severity="medium",
                ))
            seen_dates.add(b.session)

        for i in range(1, len(bars)):
            gap = (bars[i].session - bars[i - 1].session).days
            if gap > 5:
                issues.append(DataQualityIssue(
                    symbol=sym, issue_type="gap",
                    description=f"{gap}-day gap between {bars[i-1].session} and {bars[i].session}",
                    severity="medium" if gap < 10 else "high",
                ))

        for b in bars:
            if b.high < b.low:
                issues.append(DataQualityIssue(
                    symbol=sym, issue_type="invalid_ohlc",
                    description=f"High < Low on {b.session}",
                    severity="high",
                ))
            if b.volume < 0:
                issues.append(DataQualityIssue(
                    symbol=sym, issue_type="negative_volume",
                    description=f"Negative volume on {b.session}",
                    severity="high",
                ))

    max_issues = 100
    if len(issues) > max_issues:
        issues = issues[:max_issues]

    score = max(0.0, 100.0 - len(issues) * 2.0)

    return DataQualityReport(
        total_symbols=len(symbols),
        total_bars=total_bars,
        issues=issues,
        score=round(score, 1),
    )
