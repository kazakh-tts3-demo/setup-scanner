import { useState, useEffect, useMemo } from "react";
import { ArrowUpDown, ArrowUp, ArrowDown, RefreshCw } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { SectorData } from "../api/types";
import { useToast } from "../components/Toast";

type SortKey = "symbol" | "name" | "strength_1m" | "strength_3m" | "strength_6m";
type SortDir = "asc" | "desc";

const defaultSectors: SectorData[] = [
  { symbol: "XLK", name: "Technology", strength_1m: 0, strength_3m: 0, strength_6m: 0 },
  { symbol: "XLF", name: "Financials", strength_1m: 0, strength_3m: 0, strength_6m: 0 },
  { symbol: "XLE", name: "Energy", strength_1m: 0, strength_3m: 0, strength_6m: 0 },
  { symbol: "XLV", name: "Health Care", strength_1m: 0, strength_3m: 0, strength_6m: 0 },
  { symbol: "XLI", name: "Industrials", strength_1m: 0, strength_3m: 0, strength_6m: 0 },
  { symbol: "XLC", name: "Communication Services", strength_1m: 0, strength_3m: 0, strength_6m: 0 },
  { symbol: "XLY", name: "Consumer Discretionary", strength_1m: 0, strength_3m: 0, strength_6m: 0 },
  { symbol: "XLP", name: "Consumer Staples", strength_1m: 0, strength_3m: 0, strength_6m: 0 },
  { symbol: "XLU", name: "Utilities", strength_1m: 0, strength_3m: 0, strength_6m: 0 },
  { symbol: "XLRE", name: "Real Estate", strength_1m: 0, strength_3m: 0, strength_6m: 0 },
  { symbol: "XLB", name: "Materials", strength_1m: 0, strength_3m: 0, strength_6m: 0 },
];

function strengthBarWidth(val: number, maxAbs: number): number {
  if (maxAbs === 0) return 0;
  return Math.min(Math.abs(val) / maxAbs, 1) * 100;
}

export default function Sectors() {
  const [sectors, setSectors] = useState<SectorData[]>(defaultSectors);
  const [loading, setLoading] = useState(true);
  const [sortKey, setSortKey] = useState<SortKey>("strength_1m");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const { showToast } = useToast();

  const fetchSectors = async () => {
    setLoading(true);
    try {
      const { data } = await client.get<SectorData[]>("/sectors");
      if (data.length > 0) {
        setSectors(data);
      }
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSectors();
  }, []);

  const maxAbs = useMemo(() => {
    let max = 0;
    for (const s of sectors) {
      max = Math.max(
        max,
        Math.abs(s.strength_1m),
        Math.abs(s.strength_3m),
        Math.abs(s.strength_6m)
      );
    }
    return max || 1;
  }, [sectors]);

  const sorted = useMemo(() => {
    const result = [...sectors];
    result.sort((a, b) => {
      const aVal = a[sortKey];
      const bVal = b[sortKey];

      if (typeof aVal === "string" && typeof bVal === "string") {
        return sortDir === "asc"
          ? aVal.localeCompare(bVal)
          : bVal.localeCompare(aVal);
      }

      const diff = (aVal as number) - (bVal as number);
      return sortDir === "asc" ? diff : -diff;
    });
    return result;
  }, [sectors, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return <ArrowUpDown className="w-3 h-3 opacity-30" />;
    return sortDir === "asc" ? (
      <ArrowUp className="w-3 h-3 text-indigo-400" />
    ) : (
      <ArrowDown className="w-3 h-3 text-indigo-400" />
    );
  };

  const columns: { key: SortKey; label: string }[] = [
    { key: "symbol", label: "ETF" },
    { key: "name", label: "Sector" },
    { key: "strength_1m", label: "1-Month %" },
    { key: "strength_3m", label: "3-Month %" },
    { key: "strength_6m", label: "6-Month %" },
  ];

  return (
    <div className="p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Sector Strength
          </h2>
          <p className="text-sm text-slate-400">
            Relative strength across S&P 500 sector ETFs
          </p>
        </div>
        <button
          onClick={fetchSectors}
          className="flex items-center gap-2 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto rounded-lg border border-slate-700">
        <table className="w-full text-sm">
          <thead className="bg-slate-800 sticky top-0 z-10">
            <tr>
              {columns.map(({ key, label }) => (
                <th
                  key={key}
                  onClick={() => toggleSort(key)}
                  className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider cursor-pointer hover:text-slate-200 select-none"
                >
                  <div className="flex items-center gap-1">
                    {label}
                    <SortIcon col={key} />
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700/50">
            {sorted.map((sector, idx) => (
              <tr
                key={sector.symbol}
                className={`transition-colors hover:bg-slate-700/50 ${
                  idx % 2 === 0 ? "bg-slate-800/50" : "bg-slate-800/30"
                }`}
              >
                <td className="px-4 py-4 font-mono font-semibold text-slate-100">
                  {sector.symbol}
                </td>
                <td className="px-4 py-4 text-slate-300">{sector.name}</td>
                <td className="px-4 py-4">
                  <StrengthCell
                    value={sector.strength_1m}
                    maxAbs={maxAbs}
                  />
                </td>
                <td className="px-4 py-4">
                  <StrengthCell
                    value={sector.strength_3m}
                    maxAbs={maxAbs}
                  />
                </td>
                <td className="px-4 py-4">
                  <StrengthCell
                    value={sector.strength_6m}
                    maxAbs={maxAbs}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Legend */}
      <div className="mt-4 flex items-center justify-center gap-6 text-xs text-slate-500">
        <div className="flex items-center gap-2">
          <div className="w-4 h-2 rounded bg-emerald-500/50" />
          <span>Positive / Bullish</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-2 rounded bg-red-500/50" />
          <span>Negative / Bearish</span>
        </div>
      </div>
    </div>
  );
}

function StrengthCell({
  value,
  maxAbs,
}: {
  value: number;
  maxAbs: number;
}) {
  const isPositive = value >= 0;
  const width = strengthBarWidth(value, maxAbs);
  const barColor = isPositive
    ? "bg-emerald-500/40"
    : "bg-red-500/40";
  const textColor = isPositive ? "text-emerald-400" : "text-red-400";

  return (
    <div className="flex items-center gap-3">
      <span className={`font-mono font-medium w-16 text-right ${textColor}`}>
        {isPositive ? "+" : ""}
        {value.toFixed(2)}%
      </span>
      <div className="flex-1 h-3 bg-slate-700/50 rounded-full overflow-hidden relative">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}
