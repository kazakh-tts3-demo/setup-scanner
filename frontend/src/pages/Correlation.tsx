import { useState, useEffect } from "react";
import { Grid3X3, Loader2 } from "lucide-react";
import client from "../api/client";

interface CorrelationResult {
  symbols: string[];
  matrix: number[][];
}

export default function Correlation() {
  const [allSymbols, setAllSymbols] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [lookback, setLookback] = useState(60);
  const [result, setResult] = useState<CorrelationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    client.get<string[]>("/data/symbols").then(({ data }) => setAllSymbols(data)).catch(() => {});
  }, []);

  const toggleSymbol = (s: string) => {
    setSelected((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : prev.length < 10 ? [...prev, s] : prev
    );
  };

  const calculate = async () => {
    if (selected.length < 2) return;
    setLoading(true);
    setError("");
    try {
      const { data } = await client.get<CorrelationResult>("/correlation", {
        params: { symbols: selected.join(",") },
      });
      setResult(data);
    } catch (err) {
      setError("Failed to calculate correlation. Need at least 5 overlapping data points.");
    } finally {
      setLoading(false);
    }
  };

  const getColor = (val: number) => {
    if (val >= 0.7) return "bg-emerald-500/40 text-emerald-300";
    if (val >= 0.3) return "bg-emerald-500/20 text-emerald-400";
    if (val > -0.3) return "bg-slate-700 text-slate-300";
    if (val > -0.7) return "bg-red-500/20 text-red-400";
    return "bg-red-500/40 text-red-300";
  };

  return (
    <div className="p-6 h-full overflow-auto">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">Correlation Matrix</h2>
          <p className="text-sm text-slate-400">Analyze price correlation between symbols</p>
        </div>

        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">Select Symbols (2-10)</label>
            <div className="flex flex-wrap gap-2">
              {allSymbols.map((s) => (
                <button
                  key={s}
                  onClick={() => toggleSymbol(s)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-mono transition-colors ${
                    selected.includes(s)
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                  }`}
                >
                  {s}
                </button>
              ))}
              {allSymbols.length === 0 && <p className="text-sm text-slate-500">No symbols available. Import data first.</p>}
            </div>
          </div>

          <div className="flex items-end gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Lookback (days)</label>
              <input
                type="number"
                min={10}
                max={500}
                value={lookback}
                onChange={(e) => setLookback(parseInt(e.target.value) || 60)}
                className="w-32 bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <button
              onClick={calculate}
              disabled={selected.length < 2 || loading}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Grid3X3 className="w-4 h-4" />}
              Calculate
            </button>
          </div>

          {error && <p className="text-sm text-red-400">{error}</p>}
        </div>

        {result && (
          <div className="bg-slate-800 rounded-lg border border-slate-700 p-6 overflow-x-auto">
            <h3 className="text-lg font-semibold text-slate-100 mb-4">Results</h3>
            <table className="text-sm">
              <thead>
                <tr>
                  <th className="px-3 py-2 text-slate-400"></th>
                  {result.symbols.map((s) => (
                    <th key={s} className="px-3 py-2 text-slate-300 font-mono font-medium">{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.symbols.map((rowSym, i) => (
                  <tr key={rowSym}>
                    <td className="px-3 py-2 font-mono font-medium text-slate-300">{rowSym}</td>
                    {result.matrix[i].map((val, j) => (
                      <td key={j} className={`px-3 py-2 text-center font-mono rounded ${getColor(val)}`}>
                        {val.toFixed(2)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
