import { useEffect, useRef, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  createChart,
  createSeriesMarkers,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type SeriesType,
  type CandlestickData,
  type HistogramData,
  type LineData,
  type Time,
  type MouseEventParams,
} from "lightweight-charts";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  MinusCircle,
  Info,
  Minus,
  TrendingUp,
  Square,
  Trash2,
} from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { Setup, Bar, GradeCheck, SetupEvent } from "../api/types";
import { useToast } from "../components/Toast";

/* ── Indicator helpers ────────────────────────────────── */

function computeSMA(closes: number[], period: number): (number | null)[] {
  return closes.map((_, i) => {
    if (i < period - 1) return null;
    const slice = closes.slice(i - period + 1, i + 1);
    return slice.reduce((a, b) => a + b, 0) / period;
  });
}

function computeRSI(closes: number[], period: number = 14): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length < period + 1) return result;

  let avgGain = 0;
  let avgLoss = 0;

  // Initial averages over the first `period` changes
  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1];
    if (change > 0) avgGain += change;
    else avgLoss += Math.abs(change);
  }
  avgGain /= period;
  avgLoss /= period;

  const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  result[period] = 100 - 100 / (1 + rs);

  // Smoothed averages for remaining bars
  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? Math.abs(change) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    result[i] = rsi;
  }

  return result;
}

/* ── Drawing types ─────────────────────────────────────── */

type DrawingMode = "hline" | "trendline" | "rectangle" | null;

interface ClickPoint {
  time: Time;
  price: number;
}

interface Drawing {
  id: string;
  type: "hline" | "trendline" | "rectangle";
  points: ClickPoint[];
  color: string;
  seriesRefs: ISeriesApi<SeriesType>[];
}

interface SavedDrawing {
  id: string;
  type: "hline" | "trendline" | "rectangle";
  points: ClickPoint[];
  color: string;
}

const DRAWING_COLORS = {
  hline: "#f59e0b",
  trendline: "#8b5cf6",
  rectangle: "rgba(59, 130, 246, 0.5)",
} as const;

function loadDrawings(symbol: string): SavedDrawing[] {
  try {
    const raw = localStorage.getItem(`drawings_${symbol}`);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveDrawings(symbol: string, drawings: Drawing[]) {
  const toSave: SavedDrawing[] = drawings.map((d) => ({
    id: d.id,
    type: d.type,
    points: d.points,
    color: d.color,
  }));
  localStorage.setItem(`drawings_${symbol}`, JSON.stringify(toSave));
}

/* ── Timeframe type ───────────────────────────────────── */

type Timeframe = "daily" | "weekly" | "monthly";

/* ── Component ─────────────────────────────────────────── */

export default function Chart() {
  const { symbol } = useParams<{ symbol: string }>();
  const navigate = useNavigate();
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const rsiContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const rsiChartRef = useRef<IChartApi | null>(null);

  const [setup, setSetup] = useState<Setup | null>(null);
  const [bars, setBars] = useState<Bar[]>([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  // Timeframe state
  const [timeframe, setTimeframe] = useState<Timeframe>("daily");

  // Indicator state
  const [showSMA20, setShowSMA20] = useState(false);
  const [showSMA50, setShowSMA50] = useState(false);
  const [showSMA200, setShowSMA200] = useState(false);
  const [showRSI, setShowRSI] = useState(false);

  // Drawing state
  const [drawingMode, setDrawingMode] = useState<DrawingMode>(null);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [pendingClicks, setPendingClicks] = useState<ClickPoint[]>([]);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);

  /* ── Drawing helpers ─────────────────────────────────── */

  /** Materialize a saved drawing onto the current chart, returning series refs */
  const addDrawingSeries = useCallback(
    (
      chart: IChartApi,
      type: Drawing["type"],
      points: ClickPoint[],
      color: string,
    ): ISeriesApi<SeriesType>[] => {
      const seriesRefs: ISeriesApi<SeriesType>[] = [];

      if (type === "hline" && points.length >= 1) {
        const price = points[0].price;
        const range = chart.timeScale().getVisibleRange();
        const from = range ? (range.from as Time) : (bars[0]?.session as Time);
        const to = range
          ? (range.to as Time)
          : (bars[bars.length - 1]?.session as Time);
        const s = chart.addSeries(LineSeries, {
          color,
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          crosshairMarkerVisible: false,
          priceLineVisible: false,
          lastValueVisible: true,
        });
        s.setData([
          { time: from, value: price },
          { time: to, value: price },
        ]);
        seriesRefs.push(s);
      }

      if (type === "trendline" && points.length >= 2) {
        const s = chart.addSeries(LineSeries, {
          color,
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          crosshairMarkerVisible: false,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        // Ensure chronological ordering for setData
        const sorted = [...points].sort((a, b) =>
          String(a.time) < String(b.time) ? -1 : 1,
        );
        s.setData([
          { time: sorted[0].time, value: sorted[0].price },
          { time: sorted[1].time, value: sorted[1].price },
        ]);
        seriesRefs.push(s);
      }

      if (type === "rectangle" && points.length >= 2) {
        const topPrice = Math.max(points[0].price, points[1].price);
        const bottomPrice = Math.min(points[0].price, points[1].price);
        const sorted = [...points].sort((a, b) =>
          String(a.time) < String(b.time) ? -1 : 1,
        );
        const tFrom = sorted[0].time;
        const tTo = sorted[1].time;

        const topS = chart.addSeries(LineSeries, {
          color,
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          crosshairMarkerVisible: false,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        topS.setData([
          { time: tFrom, value: topPrice },
          { time: tTo, value: topPrice },
        ]);
        seriesRefs.push(topS);

        const bottomS = chart.addSeries(LineSeries, {
          color,
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          crosshairMarkerVisible: false,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        bottomS.setData([
          { time: tFrom, value: bottomPrice },
          { time: tTo, value: bottomPrice },
        ]);
        seriesRefs.push(bottomS);
      }

      return seriesRefs;
    },
    [bars],
  );

  /** Finish a drawing: add series to chart, persist, reset mode */
  const commitDrawing = useCallback(
    (type: Drawing["type"], points: ClickPoint[]) => {
      const chart = chartRef.current;
      if (!chart) return;

      const color = DRAWING_COLORS[type];
      const seriesRefs = addDrawingSeries(chart, type, points, color);
      if (seriesRefs.length === 0) return;

      const drawing: Drawing = {
        id: crypto.randomUUID(),
        type,
        points,
        color,
        seriesRefs,
      };

      setDrawings((prev) => {
        const next = [...prev, drawing];
        if (symbol) saveDrawings(symbol, next);
        return next;
      });
      setDrawingMode(null);
      setPendingClicks([]);
    },
    [addDrawingSeries, symbol],
  );

  /** Clear all user drawings from chart and state */
  const clearAllDrawings = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    drawings.forEach((d) =>
      d.seriesRefs.forEach((s) => {
        try {
          chart.removeSeries(s);
        } catch {
          /* already removed during chart rebuild */
        }
      }),
    );
    setDrawings([]);
    if (symbol) localStorage.removeItem(`drawings_${symbol}`);
    setDrawingMode(null);
    setPendingClicks([]);
  }, [drawings, symbol]);

  /** Handle chart clicks for drawing modes */
  const handleChartClick = useCallback(
    (param: MouseEventParams) => {
      if (!drawingMode) return;
      if (!param.time || !param.point) return;

      const chart = chartRef.current;
      const candle = candleSeriesRef.current;
      if (!chart || !candle) return;

      // Get the price from the y coordinate
      const price = candle.coordinateToPrice(param.point.y);
      if (price == null) return;

      const click: ClickPoint = { time: param.time as Time, price };

      if (drawingMode === "hline") {
        // Single click completes horizontal line
        commitDrawing("hline", [click]);
        return;
      }

      if (drawingMode === "trendline") {
        const next = [...pendingClicks, click];
        if (next.length >= 2) {
          commitDrawing("trendline", next);
        } else {
          setPendingClicks(next);
        }
        return;
      }

      if (drawingMode === "rectangle") {
        const next = [...pendingClicks, click];
        if (next.length >= 2) {
          commitDrawing("rectangle", next);
        } else {
          setPendingClicks(next);
        }
        return;
      }
    },
    [drawingMode, pendingClicks, commitDrawing],
  );

  /* ── Subscribe to chart clicks for drawing ───────────── */
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    chart.subscribeClick(handleChartClick);
    return () => {
      chart.unsubscribeClick(handleChartClick);
    };
  }, [handleChartClick]);

  // Fetch data (re-fetch when symbol or timeframe changes)
  useEffect(() => {
    if (!symbol) return;
    setLoading(true);

    const fetchData = async () => {
      try {
        const [setupRes, barsRes] = await Promise.allSettled([
          client.get<Setup[]>("/screener/setups", { params: { symbol } }),
          client.get<Bar[]>(`/chart/${symbol}/bars`, {
            params: { timeframe },
          }),
        ]);

        if (setupRes.status === "fulfilled" && setupRes.value.data.length > 0) {
          setSetup(setupRes.value.data[0]);
        }
        if (barsRes.status === "fulfilled") {
          setBars(barsRes.value.data);
        }
      } catch (err) {
        showToast(getErrorMessage(err), "error");
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [symbol, timeframe]);

  // Create chart
  useEffect(() => {
    if (!chartContainerRef.current || bars.length === 0) return;

    const container = chartContainerRef.current;

    const chartOptions = {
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
        vertLine: { color: "#475569", width: 1 as const, style: LineStyle.Dashed },
        horzLine: { color: "#475569", width: 1 as const, style: LineStyle.Dashed },
      },
      rightPriceScale: {
        borderColor: "#334155",
      },
      timeScale: {
        borderColor: "#334155",
        timeVisible: false,
      },
      autoSize: true,
    };

    const chart = createChart(container, chartOptions);

    chartRef.current = chart;

    // Candlestick series
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e",
      downColor: "#ef4444",
      borderUpColor: "#22c55e",
      borderDownColor: "#ef4444",
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444",
    });
    candleSeriesRef.current = candleSeries;

    // Volume series
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
    });

    chart.priceScale("volume").applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    // Map bars to chart data
    const candleData: CandlestickData[] = bars.map((b) => ({
      time: b.session as Time,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
    }));

    const volumeData: HistogramData[] = bars.map((b) => ({
      time: b.session as Time,
      value: b.volume,
      color: b.close >= b.open ? "rgba(34,197,94,0.3)" : "rgba(239,68,68,0.3)",
    }));

    candleSeries.setData(candleData);
    volumeSeries.setData(volumeData);

    // ── SMA overlays ──
    const closes = bars.map((b) => b.close);
    const times = bars.map((b) => b.session as Time);

    if (showSMA20) {
      const smaData = computeSMA(closes, 20);
      const lineData: LineData[] = [];
      smaData.forEach((v, i) => {
        if (v !== null) lineData.push({ time: times[i], value: v });
      });
      const smaSeries = chart.addSeries(LineSeries, {
        color: "#3b82f6",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        title: "SMA 20",
      });
      smaSeries.setData(lineData);
    }

    if (showSMA50) {
      const smaData = computeSMA(closes, 50);
      const lineData: LineData[] = [];
      smaData.forEach((v, i) => {
        if (v !== null) lineData.push({ time: times[i], value: v });
      });
      const smaSeries = chart.addSeries(LineSeries, {
        color: "#f97316",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        title: "SMA 50",
      });
      smaSeries.setData(lineData);
    }

    if (showSMA200) {
      const smaData = computeSMA(closes, 200);
      const lineData: LineData[] = [];
      smaData.forEach((v, i) => {
        if (v !== null) lineData.push({ time: times[i], value: v });
      });
      const smaSeries = chart.addSeries(LineSeries, {
        color: "#ef4444",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        title: "SMA 200",
      });
      smaSeries.setData(lineData);
    }

    // Draw setup levels
    if (setup) {
      const start = bars[Math.max(0, bars.length - 60)]?.session as Time;
      const end = bars[bars.length - 1]?.session as Time;

      // Trading range lines
      if (setup.range_low != null && setup.range_high != null) {
        const rangeHighLine = chart.addSeries(LineSeries, {
          color: "rgba(99,102,241,0.3)",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        rangeHighLine.setData([
          { time: start, value: setup.range_high },
          { time: end, value: setup.range_high },
        ]);

        const rangeLowLine = chart.addSeries(LineSeries, {
          color: "rgba(99,102,241,0.3)",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        rangeLowLine.setData([
          { time: start, value: setup.range_low },
          { time: end, value: setup.range_low },
        ]);
      }

      // Entry line (blue)
      if (setup.entry != null) {
        const entryLine = chart.addSeries(LineSeries, {
          color: "#6366f1",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          priceLineVisible: false,
          lastValueVisible: true,
          title: "ENTRY",
        });
        entryLine.setData([
          { time: start, value: setup.entry },
          { time: end, value: setup.entry },
        ]);
      }

      // Stop line (red)
      if (setup.stop != null) {
        const stopLine = chart.addSeries(LineSeries, {
          color: "#ef4444",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          priceLineVisible: false,
          lastValueVisible: true,
          title: "STOP",
        });
        stopLine.setData([
          { time: start, value: setup.stop },
          { time: end, value: setup.stop },
        ]);
      }

      // TP1 line (green solid)
      if (setup.tp1 != null) {
        const tp1Line = chart.addSeries(LineSeries, {
          color: "#22c55e",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          priceLineVisible: false,
          lastValueVisible: true,
          title: "TP1",
        });
        tp1Line.setData([
          { time: start, value: setup.tp1 },
          { time: end, value: setup.tp1 },
        ]);
      }

      // TP2 line (green dashed)
      if (setup.tp2 != null) {
        const tp2Line = chart.addSeries(LineSeries, {
          color: "#22c55e",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: true,
          title: "TP2",
        });
        tp2Line.setData([
          { time: start, value: setup.tp2 },
          { time: end, value: setup.tp2 },
        ]);
      }

      // Event markers
      if (setup.events && setup.events.length > 0) {
        const markers = setup.events
          .filter((ev) => ev.date)
          .map((ev) => ({
            time: ev.date as Time,
            position: "aboveBar" as const,
            color: getEventColor(ev.kind),
            shape: "circle" as const,
            text: eventLabel(ev.kind),
          }));
        if (markers.length > 0) {
          createSeriesMarkers(candleSeries, markers);
        }
      }
    }

    chart.timeScale().fitContent();

    // Restore saved drawings from localStorage
    if (symbol) {
      const saved = loadDrawings(symbol);
      const restored: Drawing[] = saved
        .map((s) => {
          const seriesRefs = addDrawingSeries(chart, s.type, s.points, s.color);
          if (seriesRefs.length === 0) return null;
          return { ...s, seriesRefs } as Drawing;
        })
        .filter((d): d is Drawing => d !== null);
      setDrawings(restored);
    }

    return () => {
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
    };
  }, [bars, setup, showSMA20, showSMA50, showSMA200]);

  // RSI sub-chart (separate pane)
  useEffect(() => {
    if (!rsiContainerRef.current || bars.length === 0 || !showRSI) {
      // Clean up RSI chart if it exists and we're toggling off
      if (rsiChartRef.current) {
        rsiChartRef.current.remove();
        rsiChartRef.current = null;
      }
      return;
    }

    const container = rsiContainerRef.current;
    const rsiChart = createChart(container, {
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
        vertLine: { color: "#475569", width: 1 as const, style: LineStyle.Dashed },
        horzLine: { color: "#475569", width: 1 as const, style: LineStyle.Dashed },
      },
      rightPriceScale: {
        borderColor: "#334155",
        scaleMargins: { top: 0.1, bottom: 0.1 },
      },
      timeScale: {
        borderColor: "#334155",
        timeVisible: false,
        visible: false,
      },
      autoSize: true,
      height: 120,
    });
    rsiChartRef.current = rsiChart;

    const closes = bars.map((b) => b.close);
    const times = bars.map((b) => b.session as Time);
    const rsiValues = computeRSI(closes, 14);

    // RSI line
    const rsiSeries = rsiChart.addSeries(LineSeries, {
      color: "#a855f7",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
      title: "RSI",
    });
    const rsiLineData: LineData[] = [];
    rsiValues.forEach((v, i) => {
      if (v !== null) rsiLineData.push({ time: times[i], value: v });
    });
    rsiSeries.setData(rsiLineData);

    // Overbought line (70)
    const obSeries = rsiChart.addSeries(LineSeries, {
      color: "#64748b",
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    if (times.length >= 2) {
      obSeries.setData([
        { time: times[0], value: 70 },
        { time: times[times.length - 1], value: 70 },
      ]);
    }

    // Oversold line (30)
    const osSeries = rsiChart.addSeries(LineSeries, {
      color: "#64748b",
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    if (times.length >= 2) {
      osSeries.setData([
        { time: times[0], value: 30 },
        { time: times[times.length - 1], value: 30 },
      ]);
    }

    rsiChart.timeScale().fitContent();

    // Sync time scales between main chart and RSI
    const mainChart = chartRef.current;
    if (mainChart) {
      mainChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (range) {
          rsiChart.timeScale().setVisibleLogicalRange(range);
        }
      });
      rsiChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (range) {
          mainChart.timeScale().setVisibleLogicalRange(range);
        }
      });
    }

    return () => {
      rsiChart.remove();
      rsiChartRef.current = null;
    };
  }, [bars, showRSI]);

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 md:gap-4 px-4 md:px-6 py-3 bg-slate-800 border-b border-slate-700 shrink-0">
        <button
          onClick={() => navigate("/")}
          className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="text-lg font-semibold font-mono text-slate-100">
          {symbol}
        </h2>
        {setup && (
          <div className="flex items-center gap-2">
            <span
              className={`text-xs font-medium px-2 py-0.5 rounded ${
                setup.direction === "long"
                  ? "text-emerald-400 bg-emerald-400/10"
                  : "text-red-400 bg-red-400/10"
              }`}
            >
              {setup.direction.toUpperCase()}
            </span>
            <span
              className={`text-xs font-medium px-2 py-0.5 rounded ${
                setup.status === "triggered"
                  ? "text-emerald-400 bg-emerald-400/10"
                  : setup.status === "forming"
                    ? "text-blue-400 bg-blue-400/10"
                    : setup.status === "invalidated"
                      ? "text-red-400 bg-red-400/10"
                      : "text-slate-400 bg-slate-400/10"
              }`}
            >
              {setup.status}
            </span>
            {setup.grade && (
              <span className="text-xs font-bold px-2 py-0.5 rounded text-indigo-400 bg-indigo-400/10">
                Grade {setup.grade}
              </span>
            )}
          </div>
        )}

        {/* Spacer to push controls to the right */}
        <div className="flex-1" />

        {/* Timeframe toggle */}
        <div className="flex items-center gap-1 bg-slate-700/50 rounded-lg p-0.5">
          {(["daily", "weekly", "monthly"] as Timeframe[]).map((tf) => (
            <button
              key={tf}
              onClick={() => setTimeframe(tf)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                timeframe === tf
                  ? "bg-indigo-500/20 text-indigo-400"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {tf === "daily" ? "D" : tf === "weekly" ? "W" : "M"}
            </button>
          ))}
        </div>

        {/* Indicator toggles */}
        <div className="flex items-center gap-1 bg-slate-700/50 rounded-lg p-0.5">
          <IndicatorToggle label="SMA 20" active={showSMA20} onClick={() => setShowSMA20((v) => !v)} />
          <IndicatorToggle label="SMA 50" active={showSMA50} onClick={() => setShowSMA50((v) => !v)} />
          <IndicatorToggle label="SMA 200" active={showSMA200} onClick={() => setShowSMA200((v) => !v)} />
          <IndicatorToggle label="RSI" active={showRSI} onClick={() => setShowRSI((v) => !v)} />
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0">
        {/* Chart area */}
        <div className="flex-1 flex flex-col min-h-0 min-w-0">
          <div
            className="flex-1 relative min-h-0"
            style={{ cursor: drawingMode ? "crosshair" : undefined }}
          >
            {loading && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80 z-20">
                <p className="text-slate-400">Loading chart data...</p>
              </div>
            )}
            {!loading && bars.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-900">
                <div className="text-center">
                  <Info className="w-10 h-10 text-slate-600 mx-auto mb-3" />
                  <p className="text-slate-400">
                    No bar data available for {symbol}
                  </p>
                  <p className="text-slate-500 text-sm mt-1">
                    Import data to view charts
                  </p>
                </div>
              </div>
            )}
            <div ref={chartContainerRef} className="absolute inset-0" />

            {/* Drawing toolbar */}
            {bars.length > 0 && (
              <div className="absolute top-3 left-3 z-10 flex flex-col gap-1 bg-slate-800/80 backdrop-blur rounded-lg p-1.5 border border-slate-700/50">
                <DrawingToolBtn
                  icon={<Minus className="w-4 h-4" />}
                  label="Horizontal Line"
                  active={drawingMode === "hline"}
                  onClick={() => {
                    setDrawingMode(drawingMode === "hline" ? null : "hline");
                    setPendingClicks([]);
                  }}
                />
                <DrawingToolBtn
                  icon={<TrendingUp className="w-4 h-4" />}
                  label="Trend Line"
                  active={drawingMode === "trendline"}
                  onClick={() => {
                    setDrawingMode(drawingMode === "trendline" ? null : "trendline");
                    setPendingClicks([]);
                  }}
                />
                <DrawingToolBtn
                  icon={<Square className="w-4 h-4" />}
                  label="Rectangle"
                  active={drawingMode === "rectangle"}
                  onClick={() => {
                    setDrawingMode(drawingMode === "rectangle" ? null : "rectangle");
                    setPendingClicks([]);
                  }}
                />
                {drawings.length > 0 && (
                  <>
                    <div className="border-t border-slate-600/50 my-0.5" />
                    <DrawingToolBtn
                      icon={<Trash2 className="w-4 h-4" />}
                      label="Clear All"
                      active={false}
                      variant="danger"
                      onClick={clearAllDrawings}
                    />
                  </>
                )}
                {drawingMode && (
                  <div className="text-[10px] text-slate-400 text-center mt-1 px-1 leading-tight max-w-[80px]">
                    {drawingMode === "hline" && "Click to place"}
                    {drawingMode === "trendline" &&
                      (pendingClicks.length === 0
                        ? "Click first point"
                        : "Click second point")}
                    {drawingMode === "rectangle" &&
                      (pendingClicks.length === 0
                        ? "Click first corner"
                        : "Click second corner")}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RSI sub-chart */}
          {showRSI && bars.length > 0 && (
            <div className="shrink-0 border-t border-slate-700" style={{ height: 120 }}>
              <div ref={rsiContainerRef} className="w-full h-full" />
            </div>
          )}
        </div>

        {/* Right panel - Setup Details */}
        {setup && (
          <div className="w-full lg:w-80 bg-slate-800 border-t lg:border-t-0 lg:border-l border-slate-700 overflow-y-auto shrink-0">
            {/* Trade Levels */}
            <div className="p-4 border-b border-slate-700">
              <h3 className="text-sm font-semibold text-slate-300 mb-3">
                Trade Levels
              </h3>
              <div className="space-y-2">
                <LevelRow label="Entry" value={setup.entry} color="text-indigo-400" />
                <LevelRow label="Stop" value={setup.stop} color="text-red-400" />
                <LevelRow label="TP1" value={setup.tp1} color="text-emerald-400" />
                <LevelRow label="TP2" value={setup.tp2} color="text-emerald-400" />
                <LevelRow label="Range High" value={setup.range_high} color="text-slate-400" />
                <LevelRow label="Range Low" value={setup.range_low} color="text-slate-400" />
                {setup.spring_low != null && (
                  <LevelRow label="Spring Low" value={setup.spring_low} color="text-yellow-400" />
                )}
              </div>
              {setup.entry && setup.stop && setup.tp1 && (
                <div className="mt-3 pt-3 border-t border-slate-700">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Risk/Reward</span>
                    <span className="text-indigo-400 font-mono font-semibold">
                      {(
                        Math.abs(setup.tp1 - setup.entry) /
                        Math.abs(setup.entry - setup.stop)
                      ).toFixed(2)}
                      :1
                    </span>
                  </div>
                </div>
              )}
              {setup.status === "triggered" && (
                <div className="mt-3 pt-3 border-t border-slate-700">
                  <button
                    onClick={() => {
                      const params = new URLSearchParams();
                      if (setup.id) params.set("setup_id", setup.id);
                      if (setup.symbol) params.set("symbol", setup.symbol);
                      if (setup.entry != null) params.set("entry", String(setup.entry));
                      if (setup.stop != null) params.set("stop", String(setup.stop));
                      if (setup.direction) params.set("direction", setup.direction);
                      navigate(`/journal?${params.toString()}`);
                    }}
                    className="w-full px-3 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-lg text-sm font-medium text-white transition-colors"
                  >
                    Take Trade
                  </button>
                </div>
              )}
            </div>

            {/* Events */}
            {setup.events && setup.events.length > 0 && (
              <div className="p-4 border-b border-slate-700">
                <h3 className="text-sm font-semibold text-slate-300 mb-3">
                  Wyckoff Events
                </h3>
                <div className="space-y-2">
                  {setup.events.map((ev, i) => (
                    <EventRow key={i} event={ev} />
                  ))}
                </div>
              </div>
            )}

            {/* Grade Checklist */}
            {setup.checks && setup.checks.length > 0 && (
              <div className="p-4">
                <h3 className="text-sm font-semibold text-slate-300 mb-3">
                  Grade Checklist
                </h3>
                <div className="space-y-1.5">
                  {setup.checks.map((check, i) => (
                    <CheckRow key={i} check={check} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Indicator toggle button ──────────────────────────── */

function IndicatorToggle({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-2 py-1 rounded-md text-xs font-medium transition-colors ${
        active
          ? "bg-indigo-500/20 text-indigo-400"
          : "text-slate-400 hover:text-slate-200"
      }`}
    >
      {label}
    </button>
  );
}

/* ── Sub-components ───────────────────────────────────── */

function LevelRow({ label, value, color }: { label: string; value: number | null; color: string }) {
  if (value == null) return null;
  return (
    <div className="flex justify-between items-center">
      <span className="text-xs text-slate-400">{label}</span>
      <span className={`text-xs font-mono font-medium ${color}`}>
        {value >= 1 ? value.toFixed(2) : value.toFixed(4)}
      </span>
    </div>
  );
}

function EventRow({ event }: { event: SetupEvent }) {
  return (
    <div className="flex items-center justify-between py-1">
      <div className="flex items-center gap-2">
        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: getEventColor(event.kind) }} />
        <span className="text-xs text-slate-300">{formatEventKind(event.kind)}</span>
      </div>
      <span className="text-xs text-slate-500 font-mono">{event.date}</span>
    </div>
  );
}

function CheckRow({ check }: { check: GradeCheck }) {
  const icon =
    check.passed === true ? (
      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
    ) : check.passed === false ? (
      <XCircle className="w-4 h-4 text-red-400" />
    ) : (
      <MinusCircle className="w-4 h-4 text-slate-500" />
    );

  return (
    <div className="flex items-center gap-2">
      {icon}
      <span className={`text-xs ${check.passed === true ? "text-slate-300" : check.passed === false ? "text-red-400" : "text-slate-500"}`}>
        {formatEventKind(check.name)}
        {check.mandatory && <span className="text-yellow-500 ml-1">*</span>}
      </span>
      {check.value != null && (
        <span className="text-xs text-slate-500 font-mono ml-auto">{check.value.toFixed(2)}</span>
      )}
    </div>
  );
}

function getEventColor(kind: string): string {
  const colors: Record<string, string> = {
    selling_climax: "#ef4444",
    automatic_rally: "#3b82f6",
    secondary_test: "#f59e0b",
    spring: "#a855f7",
    test: "#8b5cf6",
    sign_of_strength: "#22c55e",
    last_point_of_support: "#10b981",
    trigger: "#6366f1",
    range_confirmed: "#06b6d4",
    prior_decline: "#64748b",
  };
  return colors[kind] || "#64748b";
}

function eventLabel(kind: string): string {
  const labels: Record<string, string> = {
    selling_climax: "SC",
    automatic_rally: "AR",
    secondary_test: "ST",
    spring: "SP",
    test: "T",
    sign_of_strength: "SOS",
    last_point_of_support: "LPS",
    trigger: "TR",
    range_confirmed: "RC",
    prior_decline: "PD",
  };
  return labels[kind] || kind.substring(0, 2).toUpperCase();
}

function formatEventKind(kind: string): string {
  return kind
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/* ── Drawing toolbar button ────────────────────────────── */

function DrawingToolBtn({
  icon,
  label,
  active,
  variant,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  variant?: "danger";
  onClick: () => void;
}) {
  const base =
    "p-1.5 rounded-md transition-colors flex items-center justify-center";
  const cls = active
    ? `${base} bg-indigo-500/20 text-indigo-400`
    : variant === "danger"
      ? `${base} text-slate-400 hover:bg-red-500/20 hover:text-red-400`
      : `${base} text-slate-400 hover:bg-slate-700/60 hover:text-slate-200`;

  return (
    <button onClick={onClick} className={cls} title={label}>
      {icon}
    </button>
  );
}
