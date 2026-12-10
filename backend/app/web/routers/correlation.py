"""Correlation matrix endpoint."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..deps import get_current_user, get_db
from ..models import DailyBar, User
from ..schemas import CorrelationMatrix

router = APIRouter(prefix="/api/correlation", tags=["correlation"])


@router.get("", summary="Correlation matrix for symbols", response_model=CorrelationMatrix)
async def get_correlation(
    symbols: str = Query(..., description="Comma-separated symbols"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    sym_list = [s.strip().upper() for s in symbols.split(",") if s.strip()]
    if len(sym_list) < 2:
        return CorrelationMatrix(symbols=sym_list, matrix=[[1.0]] if sym_list else [])

    result = await db.execute(
        select(DailyBar)
        .where(DailyBar.symbol.in_(sym_list))
        .order_by(DailyBar.session)
    )
    bars = result.scalars().all()

    prices: dict[str, dict[str, float]] = {}
    for b in bars:
        prices.setdefault(b.symbol, {})[str(b.session)] = b.close

    returns: dict[str, dict[str, float]] = {}
    for sym, price_map in prices.items():
        sorted_dates = sorted(price_map.keys())
        ret = {}
        for i in range(1, len(sorted_dates)):
            prev = price_map[sorted_dates[i - 1]]
            curr = price_map[sorted_dates[i]]
            if prev > 0:
                ret[sorted_dates[i]] = (curr - prev) / prev
        returns[sym] = ret

    n = len(sym_list)
    matrix = [[0.0] * n for _ in range(n)]

    for i in range(n):
        for j in range(n):
            if i == j:
                matrix[i][j] = 1.0
                continue
            if j < i:
                matrix[i][j] = matrix[j][i]
                continue

            ri = returns.get(sym_list[i], {})
            rj = returns.get(sym_list[j], {})
            common = set(ri.keys()) & set(rj.keys())
            if len(common) < 5:
                matrix[i][j] = 0.0
                continue

            vals_i = [ri[d] for d in common]
            vals_j = [rj[d] for d in common]
            n_pts = len(common)
            mean_i = sum(vals_i) / n_pts
            mean_j = sum(vals_j) / n_pts
            cov = sum((a - mean_i) * (b - mean_j) for a, b in zip(vals_i, vals_j)) / n_pts
            std_i = (sum((a - mean_i) ** 2 for a in vals_i) / n_pts) ** 0.5
            std_j = (sum((b - mean_j) ** 2 for b in vals_j) / n_pts) ** 0.5
            if std_i > 0 and std_j > 0:
                matrix[i][j] = round(cov / (std_i * std_j), 4)
            else:
                matrix[i][j] = 0.0

    return CorrelationMatrix(symbols=sym_list, matrix=matrix)
