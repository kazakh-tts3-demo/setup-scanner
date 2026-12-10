import { useEffect, useRef, useState } from "react";
import {
  createChart,
  LineSeries,
  ColorType,
  LineStyle,
  type IChartApi,
  type LineData,
  type Time,
} from "lightweight-charts";
import { GitCompareArrows, Search } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { ComparisonSeries } from "../api/types";
import { useToast } from "../components/Toast";

const CHART_COLORS = [
  "#6366f1",
  "#22c55e",
  "#f59e0b",
  "#ef4444",
  "#a855f7",
  "#06b6d4",
  "#ec4899",
  "#84cc16",
  "#f97316",
  "#14b8a6",
];

export default function Compare() {
  const [input, setInput] = useState("AAPL, MSFT, GOOG");
  const [series, setSeries] = useState<ComparisonSeries[]>([]);
  const [loading, setLoading] = useState(false);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const { showToast } = useToast();

  const fetchComparison = () => {
    const symbols = input
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (symbols.length < 2) {
      showToast("Enter at least 2 symbols separated by commas", "error");
      return;
    }

    setLoading(true);
    client
      .get<ComparisonSeries[]>("/chart/compare", {
        params: { symbols: symbols.join(",") },
      })
      .then(({ data }) => setSeries(data))
      .catch((err) => showToast(getErrorMessage(err), "error"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!chartContainerRef.current || series.length === 0) return;

    const container = chartContainerRef.current;
    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: "#0f172a" },
        textColor: "#94a3b8",
        fontFamily: "system-ui, -apple-system, sans-serif",
      },
      grid: {
        vertLines: { color: "#1e293b" },
        horzLines: { color: "#1e293b" },
      },
      crosshair: {
        vertLine: {
          color: "#475569",
          width: 1 as const,
          style: LineStyle.Dashed,
        },
        horzLine: {
          color: "#475569",
          width: 1 as const,
          style: LineStyle.Dashed,
        },
      },
      rightPriceScale: { borderColor: "#334155" },
      timeScale: { borderColor: "#334155", timeVisible: false },
      autoSize: true,
    });
    chartRef.current = chart;

    series.forEach((s, i) => {
      const color = CHART_COLORS[i % CHART_COLORS.length];
      const lineSeries = chart.addSeries(LineSeries, {
        color,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: true,
        title: s.symbol,
      });
      const lineData: LineData[] = s.data.map((pt) => ({
        time: pt.session as Time,
        value: pt.value,
      }));
      lineSeries.setData(lineData);
    });

    chart.timeScale().fitContent();

    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [series]);

  return (
    <div className="h-full flex flex-col">
      <div className="px-4 md:px-6 py-4 bg-slate-800 border-b border-slate-700 shrink-0">
        <div className="flex items-center gap-3 mb-3">
          <GitCompareArrows className="w-6 h-6 text-indigo-400" />
          <h1 className="text-xl font-bold text-slate-100">
            Symbol Comparison
          </h1>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && fetchComparison()}
            placeholder="AAPL, MSFT, GOOG"
            className="flex-1 px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg text-sm text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          <button
            onClick={fetchComparison}
            disabled={loading}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors flex items-center gap-2"
          >
            <Search className="w-4 h-4" />
            Compare
          </button>
        </div>

        {series.length > 0 && (
          <div className="flex flex-wrap gap-3 mt-3">
            {series.map((s, i) => (
              <div key={s.symbol} className="flex items-center gap-1.5">
                <div
                  className="w-3 h-0.5 rounded"
                  style={{
                    backgroundColor: CHART_COLORS[i % CHART_COLORS.length],
                  }}
                />
                <span className="text-xs font-mono text-slate-300">
                  {s.symbol}
                </span>
                {s.data.length > 0 && (
                  <span
                    className={`text-xs font-mono ${
                      s.data[s.data.length - 1].value >= 100
                        ? "text-emerald-400"
                        : "text-red-400"
                    }`}
                  >
                    {s.data[s.data.length - 1].value.toFixed(1)}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 relative min-h-0">
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80 z-10">
            <p className="text-slate-400">Loading comparison data...</p>
          </div>
        )}
        {!loading && series.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center">
              <GitCompareArrows className="w-10 h-10 text-slate-600 mx-auto mb-3" />
              <p className="text-slate-400">
                Enter symbols above and click Compare
              </p>
              <p className="text-slate-500 text-sm mt-1">
                All symbols are normalized to 100 at their common start date
              </p>
            </div>
          </div>
        )}
        <div ref={chartContainerRef} className="absolute inset-0" />
      </div>
    </div>
  );
}
