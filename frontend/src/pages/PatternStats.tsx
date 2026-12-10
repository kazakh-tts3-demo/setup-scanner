import { useEffect, useState } from "react";
import { BarChart3, TrendingUp, TrendingDown, Target } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { PatternPerformance, PatternGroup } from "../api/types";
import { useToast } from "../components/Toast";

export default function PatternStats() {
  const [data, setData] = useState<PatternPerformance | null>(null);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  useEffect(() => {
    client
      .get<PatternPerformance>("/journal/stats/pattern-performance")
      .then(({ data }) => setData(data))
      .catch((err) => showToast(getErrorMessage(err), "error"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <p className="text-slate-400">Loading pattern stats...</p>
      </div>
    );
  }

  if (!data || (data.by_grade.length === 0 && data.by_direction.length === 0)) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <BarChart3 className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400">No pattern performance data yet</p>
          <p className="text-slate-500 text-sm mt-1">
            Close trades linked to setups to see win rates by pattern
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6 overflow-auto">
      <div className="flex items-center gap-3">
        <Target className="w-6 h-6 text-indigo-400" />
        <h1 className="text-xl font-bold text-slate-100">
          Pattern Win Rate Tracker
        </h1>
      </div>

      <GroupTable title="By Grade" groups={data.by_grade} />
      <GroupTable title="By Direction" groups={data.by_direction} />
      <GroupTable title="By Spring Type" groups={data.by_spring_type} />
    </div>
  );
}

function GroupTable({ title, groups }: { title: string; groups: PatternGroup[] }) {
  if (groups.length === 0) return null;

  return (
    <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-700">
        <h2 className="text-sm font-semibold text-slate-300">{title}</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-slate-400 uppercase tracking-wider border-b border-slate-700">
              <th className="px-4 py-2 text-left">Label</th>
              <th className="px-4 py-2 text-right">Trades</th>
              <th className="px-4 py-2 text-right">Wins</th>
              <th className="px-4 py-2 text-right">Losses</th>
              <th className="px-4 py-2 text-right">Win Rate</th>
              <th className="px-4 py-2 text-right">Avg R</th>
              <th className="px-4 py-2 text-right">Total PnL</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr
                key={g.label}
                className="border-b border-slate-700/50 hover:bg-slate-700/30"
              >
                <td className="px-4 py-2.5 font-medium text-slate-200">
                  {g.label}
                </td>
                <td className="px-4 py-2.5 text-right text-slate-300 font-mono">
                  {g.total}
                </td>
                <td className="px-4 py-2.5 text-right font-mono">
                  <span className="text-emerald-400 inline-flex items-center gap-1">
                    <TrendingUp className="w-3 h-3" />
                    {g.wins}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right font-mono">
                  <span className="text-red-400 inline-flex items-center gap-1">
                    <TrendingDown className="w-3 h-3" />
                    {g.losses}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right font-mono">
                  <WinRateBadge rate={g.win_rate} />
                </td>
                <td className="px-4 py-2.5 text-right font-mono">
                  {g.avg_r != null ? (
                    <span
                      className={
                        g.avg_r >= 0 ? "text-emerald-400" : "text-red-400"
                      }
                    >
                      {g.avg_r >= 0 ? "+" : ""}
                      {g.avg_r.toFixed(2)}R
                    </span>
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right font-mono">
                  <span
                    className={
                      g.total_pnl >= 0 ? "text-emerald-400" : "text-red-400"
                    }
                  >
                    {g.total_pnl >= 0 ? "+" : ""}$
                    {Math.abs(g.total_pnl).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function WinRateBadge({ rate }: { rate: number | null }) {
  if (rate == null) return <span className="text-slate-500">—</span>;
  const pct = (rate * 100).toFixed(1);
  const color =
    rate >= 0.6
      ? "text-emerald-400 bg-emerald-400/10"
      : rate >= 0.4
        ? "text-yellow-400 bg-yellow-400/10"
        : "text-red-400 bg-red-400/10";
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-medium ${color}`}>
      {pct}%
    </span>
  );
}
