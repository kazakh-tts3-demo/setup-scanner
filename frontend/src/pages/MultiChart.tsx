import { useState, useEffect, useRef } from "react";
import { LayoutPanelLeft } from "lucide-react";
import { createChart, CandlestickSeries, type IChartApi } from "lightweight-charts";
import client from "../api/client";
import type { Bar } from "../api/types";

function ChartPanel({ symbol, onSymbolChange, symbols }: { symbol: string; onSymbolChange: (s: string) => void; symbols: string[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    if (!containerRef.current || !symbol) return;

    const chart = createChart(containerRef.current, {
      width: containerRef.current.clientWidth,
      height: containerRef.current.clientHeight,
      layout: { background: { color: "transparent" }, textColor: "#94a3b8" },
      grid: { vertLines: { color: "#1e293b" }, horzLines: { color: "#1e293b" } },
      timeScale: { timeVisible: false },
    });
    chartRef.current = chart;

    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e",
      downColor: "#ef4444",
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444",
      borderVisible: false,
    });

    client.get<Bar[]>(`/chart/${symbol}/bars`).then(({ data }) => {
      const mapped = data.map((b) => ({
        time: b.session as string,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }));
      series.setData(mapped);
      chart.timeScale().fitContent();
    });

    const ro = new ResizeObserver(() => {
      if (containerRef.current) {
        chart.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [symbol]);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 overflow-hidden flex flex-col h-full">
      <div className="px-3 py-2 border-b border-gray-100 dark:border-slate-700 flex items-center gap-2 shrink-0">
        <select
          value={symbol}
          onChange={(e) => onSymbolChange(e.target.value)}
          className="bg-gray-50 dark:bg-slate-700 text-sm rounded px-2 py-1 border border-gray-200 dark:border-slate-600"
        >
          <option value="">Select...</option>
          {symbols.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        {symbol && <span className="text-xs font-mono font-semibold">{symbol}</span>}
      </div>
      <div ref={containerRef} className="flex-1 min-h-0" />
    </div>
  );
}

export default function MultiChart() {
  const [symbols, setSymbols] = useState<string[]>([]);
  const [panels, setPanels] = useState(["", "", "", ""]);

  useEffect(() => {
    client.get<string[]>("/data/symbols").then(({ data }) => {
      setSymbols(data);
      if (data.length >= 4) {
        setPanels(data.slice(0, 4));
      } else if (data.length > 0) {
        const p = [...data];
        while (p.length < 4) p.push("");
        setPanels(p);
      }
    });
  }, []);

  const updatePanel = (idx: number, sym: string) => {
    setPanels((prev) => {
      const next = [...prev];
      next[idx] = sym;
      return next;
    });
  };

  return (
    <div className="p-4 h-full flex flex-col">
      <div className="flex items-center gap-2 mb-4">
        <LayoutPanelLeft className="w-5 h-5 text-indigo-400" />
        <h2 className="text-xl font-semibold">Multi-Chart</h2>
        <p className="text-sm text-gray-500 dark:text-slate-400 ml-2">2x2 chart grid</p>
      </div>
      <div className="grid grid-cols-2 grid-rows-2 gap-3 flex-1 min-h-0">
        {panels.map((sym, i) => (
          <ChartPanel key={i} symbol={sym} onSymbolChange={(s) => updatePanel(i, s)} symbols={symbols} />
        ))}
      </div>
    </div>
  );
}
