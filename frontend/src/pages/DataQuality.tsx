import { useEffect, useState } from "react";
import { ShieldCheck, AlertTriangle, CheckCircle, XCircle } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { DataQualityReport } from "../api/types";

const severityBadge = {
  low: "bg-blue-500/20 text-blue-400",
  medium: "bg-yellow-500/20 text-yellow-400",
  high: "bg-red-500/20 text-red-400",
};

export default function DataQuality() {
  const [report, setReport] = useState<DataQualityReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const { data } = await client.get("/data-quality");
        setReport(data);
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
        <ShieldCheck className="w-6 h-6" /> Data Quality
      </h1>

      {error && <div className="bg-red-500/10 text-red-400 p-3 rounded">{error}</div>}

      {report && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-4">
              <div className="text-xs text-gray-500 dark:text-slate-400">Total Symbols</div>
              <div className="text-2xl font-bold mt-1">{report.total_symbols}</div>
            </div>
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-4">
              <div className="text-xs text-gray-500 dark:text-slate-400">Total Bars</div>
              <div className="text-2xl font-bold mt-1">{report.total_bars.toLocaleString()}</div>
            </div>
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-4">
              <div className="text-xs text-gray-500 dark:text-slate-400">Issues Found</div>
              <div className="text-2xl font-bold mt-1">{report.issues.length}</div>
            </div>
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-4">
              <div className="text-xs text-gray-500 dark:text-slate-400">Quality Score</div>
              <div className={`text-2xl font-bold mt-1 ${report.score >= 80 ? "text-green-400" : report.score >= 50 ? "text-yellow-400" : "text-red-400"}`}>
                {report.score}%
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-lg shadow overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-slate-700">
                <tr>
                  <th className="text-left p-3 font-medium">Symbol</th>
                  <th className="text-left p-3 font-medium">Issue Type</th>
                  <th className="text-left p-3 font-medium">Description</th>
                  <th className="text-left p-3 font-medium">Severity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                {report.issues.map((issue, i) => (
                  <tr key={i}>
                    <td className="p-3 font-semibold">{issue.symbol}</td>
                    <td className="p-3 text-xs">{issue.issue_type.replace(/_/g, " ")}</td>
                    <td className="p-3 text-xs">{issue.description}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded text-xs ${severityBadge[issue.severity]}`}>
                        {issue.severity}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {report.issues.length === 0 && (
              <div className="p-8 text-center text-green-400 flex flex-col items-center gap-2">
                <CheckCircle className="w-8 h-8" />
                <span>All data looks clean!</span>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
