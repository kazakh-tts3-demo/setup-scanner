import { useEffect, useState } from "react";
import { PieChart } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { AttributionData, AttributionDimension } from "../api/types";

const TABS = [
  { key: "by_symbol", label: "Symbol" },
  { key: "by_direction", label: "Direction" },
  { key: "by_grade", label: "Grade" },
  { key: "by_month", label: "Month" },
  { key: "by_weekday", label: "Weekday" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function BarChart({ data }: { data: AttributionDimension[] }) {
  if (data.length === 0) return <div className="p-8 text-center text-gray-400">No data</div>;
  const maxAbs = Math.max(...data.map((d) => Math.abs(d.pnl)), 1);

  return (
    <div className="space-y-2">
      {data.sort((a, b) => b.pnl - a.pnl).map((d) => {
        const pct = (Math.abs(d.pnl) / maxAbs) * 100;
        const isPositive = d.pnl >= 0;
        return (
          <div key={d.label} className="flex items-center gap-3">
            <span className="w-20 text-xs text-right font-medium truncate">{d.label}</span>
            <div className="flex-1 flex items-center">
              <div className="w-full bg-gray-100 dark:bg-slate-700 rounded-full h-6 relative overflow-hidden">
                <div
                  className={`h-full rounded-full ${isPositive ? "bg-green-500/70" : "bg-red-500/70"}`}
                  style={{ width: `${pct}%` }}
                />
                <span className="absolute inset-0 flex items-center px-2 text-xs font-medium">
                  {isPositive ? "+" : ""}{d.pnl.toFixed(0)} ({d.trades} trades{d.win_rate != null ? `, ${d.win_rate}% WR` : ""})
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function Attribution() {
  const [data, setData] = useState<AttributionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<TabKey>("by_symbol");

  useEffect(() => {
    (async () => {
      try {
        const { data: d } = await client.get("/attribution");
        setData(d);
      } catch (e) {
        setError(getErrorMessage(e));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <div className="p-6 text-gray-400">Loading...</div>;

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <PieChart className="w-6 h-6" /> Performance Attribution
      </h1>

      {error && <div className="bg-red-500/10 text-red-400 p-3 rounded">{error}</div>}

      <div className="flex gap-1 bg-gray-100 dark:bg-slate-700 p-1 rounded-lg w-fit">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3 py-1.5 text-sm rounded-md transition-colors ${tab === t.key ? "bg-white dark:bg-slate-600 shadow font-medium" : "text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
        {data && <BarChart data={data[tab]} />}
      </div>
    </div>
  );
}
