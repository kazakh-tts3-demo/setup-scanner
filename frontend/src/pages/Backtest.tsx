import { useState, useMemo } from "react";
import { FlaskConical, Loader2 } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { BacktestResult, BacktestSummaryRow, BacktestSignal } from "../api/types";
import { useToast } from "../components/Toast";

type Tab = "summary" | "signals" | "untriggered";

/** Group summary rows by dimension type. */
function groupByDimension(rows: BacktestSummaryRow[]): Record<string, BacktestSummaryRow[]> {
  const groups: Record<string, BacktestSummaryRow[]> = {};
  for (const row of rows) {
    const key = row.dimension;
    if (!groups[key]) groups[key] = [];
    groups[key].push(row);
  }
  return groups;
}

/** Human-friendly dimension title. */
function dimensionTitle(dim: string): string {
  const titles: Record<string, string> = {
    overall: "Overall",
    year: "By Year",
    grade: "By Grade",
    spring_type: "By Spring Type",
    direction: "By Direction",
  };
  return titles[dim] || dim.charAt(0).toUpperCase() + dim.slice(1).replace(/_/g, " ");
}

/** Canonical dimension ordering. */
const DIMENSION_ORDER = ["overall", "year", "grade", "spring_type", "direction"];

function dimensionSortKey(dim: string): number {
  const idx = DIMENSION_ORDER.indexOf(dim);
  return idx >= 0 ? idx : 999;
}

/** Render a colored percentage bar. */
function RateBar({ value }: { value: number | null }) {
  if (value === null) return <span className="text-slate-500">-</span>;
  const pct = value * 100;
  const isGood = pct >= 50;
  return (
    <div className="flex items-center gap-2">
      <div className="w-20 h-2 bg-slate-700 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${isGood ? "bg-emerald-500" : "bg-red-500"}`}
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>
      <span className={`text-xs font-mono ${isGood ? "text-emerald-400" : "text-red-400"}`}>
        {pct.toFixed(1)}%
      </span>
    </div>
  );
}

/** Render a colored R bar. */
function RBar({ value }: { value: number | null }) {
  if (value === null) return <span className="text-slate-500">-</span>;
  const isPositive = value >= 0;
  // Normalize to 0-100 range for display (cap at +/- 3R)
  const absNorm = Math.min(Math.abs(value) / 3, 1) * 100;
  return (
    <div className="flex items-center gap-2">
      <div className="w-20 h-2 bg-slate-700 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${isPositive ? "bg-emerald-500" : "bg-red-500"}`}
          style={{ width: `${absNorm}%` }}
        />
      </div>
      <span className={`text-xs font-mono ${isPositive ? "text-emerald-400" : "text-red-400"}`}>
        {value >= 0 ? "+" : ""}{value.toFixed(2)}R
      </span>
    </div>
  );
}

/** A single dimension breakdown card. */
function BreakdownCard({
  dimension,
  rows,
}: {
  dimension: string;
  rows: BacktestSummaryRow[];
}) {
  const isOverall = dimension === "overall";

  return (
    <div
      className={`rounded-lg border ${
        isOverall
          ? "border-indigo-500/40 bg-indigo-500/5"
          : "border-slate-700 bg-slate-800"
      }`}
    >
      <div
        className={`px-4 py-3 border-b ${
          isOverall ? "border-indigo-500/30" : "border-slate-700"
        }`}
      >
        <h4
          className={`text-sm font-semibold ${
            isOverall ? "text-indigo-300" : "text-slate-200"
          }`}
        >
          {dimensionTitle(dimension)}
        </h4>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className="px-4 py-2 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
              Value
            </th>
            <th className="px-4 py-2 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
              Triggered
            </th>
            <th className="px-4 py-2 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
              Resolved
            </th>
            <th className="px-4 py-2 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
              TP1 Rate
            </th>
            <th className="px-4 py-2 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">
              Avg Net R
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-700/50">
          {rows.map((row) => (
            <tr
              key={`${row.dimension}-${row.value}`}
              className={`transition-colors hover:bg-slate-700/30 ${
                isOverall ? "bg-indigo-500/5" : ""
              }`}
            >
              <td
                className={`px-4 py-2.5 font-mono font-semibold ${
                  isOverall ? "text-indigo-300" : "text-slate-100"
                }`}
              >
                {row.value}
              </td>
              <td className="px-4 py-2.5 font-mono text-slate-200">
                {row.triggered_setups}
              </td>
              <td className="px-4 py-2.5 font-mono text-slate-200">
                {row.resolved_trades}
              </td>
              <td className="px-4 py-2.5">
                <RateBar value={row.tp1_before_stop_rate} />
              </td>
              <td className="px-4 py-2.5">
                <RBar value={row.average_net_r} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Backtest() {
  const [feeBps, setFeeBps] = useState("0");
  const [slippageBps, setSlippageBps] = useState("0");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("summary");
  const { showToast } = useToast();

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    setResult(null);
    try {
      const { data } = await client.post<BacktestResult>("/backtest/run", {
        fee_bps: parseFloat(feeBps || "0"),
        slippage_bps: parseFloat(slippageBps || "0"),
      });
      setResult(data);
      showToast("Backtest completed successfully", "success");
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setRunning(false);
    }
  };

  const groupedSummary = useMemo(() => {
    if (!result) return {};
    return groupByDimension(result.summary);
  }, [result]);

  const sortedDimensions = useMemo(() => {
    return Object.keys(groupedSummary).sort(
      (a, b) => dimensionSortKey(a) - dimensionSortKey(b),
    );
  }, [groupedSummary]);

  return (
    <div className="p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">Backtest</h2>
          <p className="text-sm text-slate-400">
            Run historical simulations on detected setups
          </p>
        </div>
      </div>

      {/* Config Form */}
      <div className="bg-slate-800 rounded-lg border border-slate-700 p-6 mb-4">
        <div className="flex items-center gap-2 mb-4">
          <FlaskConical className="w-5 h-5 text-indigo-400" />
          <h3 className="text-lg font-semibold text-slate-100">
            Execution Assumptions
          </h3>
        </div>

        <form onSubmit={handleRun} className="flex items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Fee (bps)
            </label>
            <input
              type="number"
              step="any"
              min="0"
              value={feeBps}
              onChange={(e) => setFeeBps(e.target.value)}
              className="w-32 bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
              placeholder="0"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Slippage (bps)
            </label>
            <input
              type="number"
              step="any"
              min="0"
              value={slippageBps}
              onChange={(e) => setSlippageBps(e.target.value)}
              className="w-32 bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
              placeholder="0"
            />
          </div>
          <button
            type="submit"
            disabled={running}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
          >
            {running ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FlaskConical className="w-4 h-4" />
            )}
            {running ? "Running..." : "Run Backtest"}
          </button>
        </form>
      </div>

      {/* Results */}
      {result && (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Tab buttons */}
          <div className="flex gap-1 mb-4">
            {(["summary", "signals", "untriggered"] as Tab[]).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                  activeTab === tab
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200"
                }`}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>

          {/* Summary Tab - Breakdown Cards */}
          {activeTab === "summary" && (
            <div className="flex-1 overflow-auto space-y-4">
              {result.summary.length === 0 ? (
                <div className="text-center py-12 text-slate-500">
                  No summary data available
                </div>
              ) : (
                sortedDimensions.map((dim) => (
                  <BreakdownCard
                    key={dim}
                    dimension={dim}
                    rows={groupedSummary[dim]}
                  />
                ))
              )}
            </div>
          )}

          {/* Signals Tab */}
          {activeTab === "signals" && (
            <div className="flex-1 overflow-auto rounded-lg border border-slate-700">
              <table className="w-full text-sm">
                <thead className="bg-slate-800 sticky top-0 z-10">
                  <tr>
                    {[
                      "Symbol",
                      "Dir",
                      "Grade",
                      "Trigger",
                      "Outcome",
                      "Entry Fill",
                      "Exit Fill",
                      "Net R",
                    ].map((h) => (
                      <th
                        key={h}
                        className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/50">
                  {result.signals.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-4 py-12 text-center text-slate-500"
                      >
                        No signal data available
                      </td>
                    </tr>
                  ) : (
                    result.signals.map((sig: BacktestSignal, idx: number) => {
                      const setup = sig.setup;
                      const trade = sig.trade;
                      const grade = sig.grade
                        ? (sig.grade as Record<string, unknown>).grade
                        : null;
                      return (
                        <tr
                          key={idx}
                          className={`transition-colors hover:bg-slate-700/50 ${
                            idx % 2 === 0
                              ? "bg-slate-800/50"
                              : "bg-slate-800/30"
                          }`}
                        >
                          <td className="px-4 py-3 font-mono font-semibold text-slate-100">
                            {setup.symbol as string}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-medium px-2 py-0.5 rounded ${
                                setup.direction === "long"
                                  ? "text-emerald-400 bg-emerald-400/10"
                                  : "text-red-400 bg-red-400/10"
                              }`}
                            >
                              {(setup.direction as string || "").toUpperCase()}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-xs font-bold px-2 py-0.5 rounded text-indigo-400 bg-indigo-400/10">
                              {(grade as string) || "-"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-400 font-mono">
                            {(setup.trigger_date as string) || "-"}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-medium px-2 py-0.5 rounded ${
                                trade.outcome === "tp1"
                                  ? "text-emerald-400 bg-emerald-400/10"
                                  : trade.outcome === "stop"
                                    ? "text-red-400 bg-red-400/10"
                                    : "text-slate-400 bg-slate-400/10"
                              }`}
                            >
                              {trade.outcome}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-200">
                            {trade.entry_fill != null
                              ? trade.entry_fill.toFixed(2)
                              : "-"}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-200">
                            {trade.exit_fill != null
                              ? trade.exit_fill.toFixed(2)
                              : "-"}
                          </td>
                          <td
                            className={`px-4 py-3 font-mono font-medium ${
                              trade.net_r != null && trade.net_r >= 0
                                ? "text-emerald-400"
                                : "text-red-400"
                            }`}
                          >
                            {trade.net_r != null
                              ? `${trade.net_r >= 0 ? "+" : ""}${trade.net_r.toFixed(2)}R`
                              : "-"}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Untriggered Tab */}
          {activeTab === "untriggered" && (
            <div className="flex-1 overflow-auto rounded-lg border border-slate-700">
              <table className="w-full text-sm">
                <thead className="bg-slate-800 sticky top-0 z-10">
                  <tr>
                    {[
                      "Symbol",
                      "Direction",
                      "Spring Type",
                      "Range Low",
                      "Range High",
                      "Status",
                      "Detected",
                    ].map((h) => (
                      <th
                        key={h}
                        className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/50">
                  {result.untriggered.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-12 text-center text-slate-500"
                      >
                        No untriggered setups
                      </td>
                    </tr>
                  ) : (
                    result.untriggered.map(
                      (row: Record<string, unknown>, idx: number) => (
                        <tr
                          key={idx}
                          className={`transition-colors hover:bg-slate-700/50 ${
                            idx % 2 === 0
                              ? "bg-slate-800/50"
                              : "bg-slate-800/30"
                          }`}
                        >
                          <td className="px-4 py-3 font-mono font-semibold text-slate-100">
                            {row.symbol as string}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-medium px-2 py-0.5 rounded ${
                                row.direction === "long"
                                  ? "text-emerald-400 bg-emerald-400/10"
                                  : "text-red-400 bg-red-400/10"
                              }`}
                            >
                              {((row.direction as string) || "").toUpperCase()}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-200">
                            {row.spring_type != null
                              ? String(row.spring_type)
                              : "-"}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-200">
                            {row.range_low != null
                              ? Number(row.range_low).toFixed(2)
                              : "-"}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-200">
                            {row.range_high != null
                              ? Number(row.range_high).toFixed(2)
                              : "-"}
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-xs font-medium px-2 py-0.5 rounded text-slate-400 bg-slate-400/10">
                              {(row.status as string) || "untriggered"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-400 font-mono">
                            {(row.detected_session as string) ||
                              (row.detect_date as string) ||
                              "-"}
                          </td>
                        </tr>
                      ),
                    )
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Empty state */}
      {!result && !running && (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <FlaskConical className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <p className="text-slate-500 text-sm">No backtest results yet</p>
            <p className="text-slate-600 text-xs mt-1">
              Configure parameters above and click "Run Backtest"
            </p>
          </div>
        </div>
      )}

      {/* Loading state */}
      {running && (
        <div className="flex-1 flex items-center justify-center">
          <div className="flex items-center gap-3 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin" />
            <span className="text-sm">Running backtest simulation...</span>
          </div>
        </div>
      )}
    </div>
  );
}
