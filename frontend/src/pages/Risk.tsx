import { useEffect, useState } from "react";
import { ShieldAlert, AlertTriangle, PieChart } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { RiskSummary } from "../api/types";
import { useToast } from "../components/Toast";

export default function Risk() {
  const [data, setData] = useState<RiskSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  useEffect(() => {
    client
      .get<RiskSummary>("/risk/summary")
      .then(({ data }) => setData(data))
      .catch((err) => showToast(getErrorMessage(err), "error"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <p className="text-slate-400">Loading risk data...</p>
      </div>
    );
  }

  if (!data || data.num_open_positions === 0) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <ShieldAlert className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400">No open positions</p>
          <p className="text-slate-500 text-sm mt-1">
            Open trades in the journal to see risk analysis
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6 overflow-auto">
      <div className="flex items-center gap-3">
        <ShieldAlert className="w-6 h-6 text-indigo-400" />
        <h1 className="text-xl font-bold text-slate-100">Risk Dashboard</h1>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label="Open Positions"
          value={String(data.num_open_positions)}
        />
        <StatCard
          label="Total Exposure"
          value={`$${data.total_exposure.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
        />
        <StatCard
          label="Total Risk"
          value={`$${data.total_risk_dollars.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
          color="text-red-400"
        />
        <StatCard
          label="Risk % of Account"
          value={
            data.risk_pct_of_account != null
              ? `${data.risk_pct_of_account.toFixed(2)}%`
              : "—"
          }
          color={
            data.risk_pct_of_account != null && data.risk_pct_of_account > 5
              ? "text-red-400"
              : "text-emerald-400"
          }
        />
      </div>

      {/* Warning banner */}
      {data.risk_pct_of_account != null && data.risk_pct_of_account > 5 && (
        <div className="flex items-center gap-3 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-lg">
          <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
          <p className="text-sm text-red-300">
            Portfolio risk exceeds 5% of account. Consider reducing position
            sizes.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Sector Exposure */}
        <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-700 flex items-center gap-2">
            <PieChart className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-300">
              Sector Exposure
            </h2>
          </div>
          {data.sector_exposure.length > 0 ? (
            <div className="p-4 space-y-3">
              {data.sector_exposure.map((s) => (
                <div key={s.sector}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-300">{s.sector}</span>
                    <span className="text-slate-400 font-mono">
                      ${s.exposure.toLocaleString(undefined, { maximumFractionDigits: 0 })} ({s.pct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-700 rounded-full h-2">
                    <div
                      className="bg-indigo-500 h-2 rounded-full transition-all"
                      style={{ width: `${Math.min(s.pct, 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 text-sm text-slate-500">
              No sector data available. Add sector mappings in Reference.
            </div>
          )}
        </div>

        {/* Position Concentration */}
        <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-700">
            <h2 className="text-sm font-semibold text-slate-300">
              Position Concentration
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-slate-400 uppercase tracking-wider border-b border-slate-700">
                  <th className="px-4 py-2 text-left">Symbol</th>
                  <th className="px-4 py-2 text-left">Dir</th>
                  <th className="px-4 py-2 text-right">Value</th>
                  <th className="px-4 py-2 text-right">Risk $</th>
                  <th className="px-4 py-2 text-right">% Acct</th>
                </tr>
              </thead>
              <tbody>
                {data.concentration.map((c) => (
                  <tr
                    key={c.symbol}
                    className="border-b border-slate-700/50 hover:bg-slate-700/30"
                  >
                    <td className="px-4 py-2.5 font-mono font-medium text-slate-200">
                      {c.symbol}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`text-xs font-medium px-1.5 py-0.5 rounded ${
                          c.direction === "long"
                            ? "text-emerald-400 bg-emerald-400/10"
                            : "text-red-400 bg-red-400/10"
                        }`}
                      >
                        {c.direction.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-300">
                      $
                      {c.position_value.toLocaleString(undefined, {
                        maximumFractionDigits: 0,
                      })}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-red-400">
                      $
                      {c.risk_dollars.toLocaleString(undefined, {
                        maximumFractionDigits: 0,
                      })}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      <span
                        className={
                          c.pct_of_account > 10
                            ? "text-red-400"
                            : c.pct_of_account > 5
                              ? "text-yellow-400"
                              : "text-slate-300"
                        }
                      >
                        {c.pct_of_account.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Daily VaR */}
      {data.daily_var != null && (
        <div className="bg-slate-800 rounded-xl border border-slate-700 p-4">
          <h2 className="text-sm font-semibold text-slate-300 mb-2">
            Estimated Daily Value at Risk (2%)
          </h2>
          <p className="text-2xl font-mono font-bold text-amber-400">
            $
            {data.daily_var.toLocaleString(undefined, {
              maximumFractionDigits: 0,
            })}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Approximate maximum daily loss under normal market conditions (2%
            move assumption)
          </p>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  color = "text-slate-100",
}: {
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <div className="bg-slate-800 rounded-xl border border-slate-700 p-4">
      <p className="text-xs text-slate-400 mb-1">{label}</p>
      <p className={`text-lg font-mono font-bold ${color}`}>{value}</p>
    </div>
  );
}
