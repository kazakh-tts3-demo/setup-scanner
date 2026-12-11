import { useState, useEffect } from "react";
import { RefreshCw } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { HeatmapCell } from "../api/types";
import { useToast } from "../components/Toast";

function getCellColor(pnlPct: number): string {
  if (pnlPct >= 5) return "bg-emerald-600";
  if (pnlPct >= 2) return "bg-emerald-700";
  if (pnlPct >= 0) return "bg-emerald-800";
  if (pnlPct >= -2) return "bg-red-800";
  if (pnlPct >= -5) return "bg-red-700";
  return "bg-red-600";
}

function getTextColor(pnlPct: number): string {
  if (Math.abs(pnlPct) >= 2) return "text-white";
  return "text-slate-200";
}

export default function Heatmap() {
  const [cells, setCells] = useState<HeatmapCell[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoveredSymbol, setHoveredSymbol] = useState<string | null>(null);
  const { showToast } = useToast();

  const fetchData = async () => {
    setLoading(true);
    try {
      const { data } = await client.get<HeatmapCell[]>("/risk/heatmap");
      setCells(data);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      setCells([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const sectors = Array.from(new Set(cells.map((c) => c.sector || "Other")));
  const totalValue = cells.reduce((sum, c) => sum + Math.abs(c.position_value), 0);
  const hoveredCell = cells.find((c) => c.symbol === hoveredSymbol);

  return (
    <div className="p-3 sm:p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Portfolio Heatmap
          </h2>
          <p className="text-sm text-slate-400">
            Position sizes colored by P&L performance
          </p>
        </div>
        <button
          onClick={fetchData}
          className="flex items-center gap-2 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Tooltip */}
      {hoveredCell && (
        <div className="mb-3 bg-slate-800 rounded-lg border border-slate-700 p-3 flex gap-6 text-sm">
          <div>
            <span className="text-slate-400">Symbol: </span>
            <span className="font-mono font-semibold text-slate-100">
              {hoveredCell.symbol}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Value: </span>
            <span className="font-mono text-slate-200">
              ${hoveredCell.position_value.toLocaleString()}
            </span>
          </div>
          <div>
            <span className="text-slate-400">P&L: </span>
            <span
              className={`font-mono ${
                hoveredCell.pnl >= 0 ? "text-emerald-400" : "text-red-400"
              }`}
            >
              {hoveredCell.pnl >= 0 ? "+" : ""}${hoveredCell.pnl.toFixed(2)}
            </span>
          </div>
          <div>
            <span className="text-slate-400">P&L %: </span>
            <span
              className={`font-mono ${
                hoveredCell.pnl_pct >= 0 ? "text-emerald-400" : "text-red-400"
              }`}
            >
              {hoveredCell.pnl_pct >= 0 ? "+" : ""}
              {hoveredCell.pnl_pct.toFixed(2)}%
            </span>
          </div>
          <div>
            <span className="text-slate-400">Allocation: </span>
            <span className="font-mono text-slate-200">
              {hoveredCell.allocation_pct.toFixed(1)}%
            </span>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex-1 flex items-center justify-center text-slate-400">
          <RefreshCw className="w-6 h-6 animate-spin" />
        </div>
      ) : cells.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-slate-500">
          <p>No open positions to display</p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto space-y-4">
          {sectors.map((sector) => {
            const sectorCells = cells
              .filter((c) => (c.sector || "Other") === sector)
              .sort((a, b) => b.allocation_pct - a.allocation_pct);

            return (
              <div key={sector}>
                <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  {sector}
                </h3>
                <div className="flex flex-wrap gap-1">
                  {sectorCells.map((cell) => {
                    const minSize = 60;
                    const maxSize = 200;
                    const size = Math.max(
                      minSize,
                      Math.min(maxSize, (cell.allocation_pct / 100) * 600 + minSize)
                    );

                    return (
                      <div
                        key={cell.symbol}
                        onMouseEnter={() => setHoveredSymbol(cell.symbol)}
                        onMouseLeave={() => setHoveredSymbol(null)}
                        className={`${getCellColor(cell.pnl_pct)} rounded-lg flex flex-col items-center justify-center cursor-pointer transition-all hover:ring-2 hover:ring-indigo-400 ${getTextColor(cell.pnl_pct)}`}
                        style={{
                          width: size,
                          height: size * 0.7,
                        }}
                      >
                        <span className="font-mono font-bold text-sm">
                          {cell.symbol}
                        </span>
                        <span className="text-[11px] font-mono">
                          {cell.pnl_pct >= 0 ? "+" : ""}
                          {cell.pnl_pct.toFixed(1)}%
                        </span>
                        <span className="text-[9px] opacity-70">
                          {cell.allocation_pct.toFixed(0)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Legend */}
          <div className="flex items-center gap-2 mt-4 text-xs text-slate-400">
            <span>P&L:</span>
            <div className="flex items-center gap-1">
              <div className="w-4 h-4 rounded bg-red-600" />
              <span>&lt;-5%</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-4 h-4 rounded bg-red-700" />
              <span>-5 to -2%</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-4 h-4 rounded bg-red-800" />
              <span>-2 to 0%</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-4 h-4 rounded bg-emerald-800" />
              <span>0 to 2%</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-4 h-4 rounded bg-emerald-700" />
              <span>2 to 5%</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-4 h-4 rounded bg-emerald-600" />
              <span>&gt;5%</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
