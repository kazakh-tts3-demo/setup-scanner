import { useState, useEffect } from "react";
import {
  Link as LinkIcon,
  Plus,
  Pencil,
  Trash2,
  Save,
  X,
  Loader2,
} from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { ReferenceMapping } from "../api/types";
import { useToast } from "../components/Toast";

interface EditRow {
  symbol: string;
  benchmark: string;
  sector: string;
  earnings_applicable: boolean;
  isNew: boolean;
}

export default function Reference() {
  const [mappings, setMappings] = useState<ReferenceMapping[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<EditRow | null>(null);
  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();

  const fetchMappings = async () => {
    setLoading(true);
    try {
      const { data } = await client.get<ReferenceMapping[]>("/reference");
      setMappings(data);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMappings();
  }, []);

  const handleAdd = () => {
    setEditing({
      symbol: "",
      benchmark: "",
      sector: "",
      earnings_applicable: true,
      isNew: true,
    });
  };

  const handleEdit = (m: ReferenceMapping) => {
    setEditing({
      symbol: m.symbol,
      benchmark: m.benchmark || "",
      sector: m.sector || "",
      earnings_applicable: m.earnings_applicable,
      isNew: false,
    });
  };

  const handleCancel = () => {
    setEditing(null);
  };

  const handleSave = async () => {
    if (!editing) return;
    if (editing.isNew && !editing.symbol.trim()) {
      showToast("Symbol is required", "error");
      return;
    }

    setSaving(true);
    try {
      await client.put(`/reference/${editing.symbol.toUpperCase()}`, {
        benchmark: editing.benchmark || null,
        sector: editing.sector || null,
        earnings_applicable: editing.earnings_applicable,
      });
      showToast(
        editing.isNew ? "Reference mapping created" : "Reference mapping updated",
        "success",
      );
      setEditing(null);
      await fetchMappings();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (symbol: string) => {
    try {
      await client.delete(`/reference/${symbol}`);
      showToast(`Deleted mapping for ${symbol}`, "success");
      setMappings((prev) => prev.filter((m) => m.symbol !== symbol));
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  if (loading) {
    return (
      <div className="p-6 h-full flex items-center justify-center">
        <div className="flex items-center gap-2 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm">Loading reference data...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Reference Data
          </h2>
          <p className="text-sm text-slate-400">
            Manage symbol benchmarks, sectors, and earnings flags
          </p>
        </div>
        <button
          onClick={handleAdd}
          disabled={editing !== null}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Symbol
        </button>
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6 mb-4">
          <div className="flex items-center gap-2 mb-4">
            <LinkIcon className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-semibold text-slate-100">
              {editing.isNew ? "Add Reference Mapping" : `Edit ${editing.symbol}`}
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Symbol
              </label>
              <input
                type="text"
                value={editing.symbol}
                disabled={!editing.isNew}
                onChange={(e) =>
                  setEditing({ ...editing, symbol: e.target.value })
                }
                className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500 disabled:opacity-50"
                placeholder="AAPL"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Benchmark
              </label>
              <input
                type="text"
                value={editing.benchmark}
                onChange={(e) =>
                  setEditing({ ...editing, benchmark: e.target.value })
                }
                className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                placeholder="SPY"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Sector
              </label>
              <input
                type="text"
                value={editing.sector}
                onChange={(e) =>
                  setEditing({ ...editing, sector: e.target.value })
                }
                className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                placeholder="XLK"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Earnings Applicable
              </label>
              <button
                type="button"
                onClick={() =>
                  setEditing({
                    ...editing,
                    earnings_applicable: !editing.earnings_applicable,
                  })
                }
                className={`relative inline-flex h-9 w-16 items-center rounded-full transition-colors ${
                  editing.earnings_applicable ? "bg-indigo-600" : "bg-slate-600"
                }`}
              >
                <span
                  className={`inline-block h-7 w-7 transform rounded-full bg-white transition-transform ${
                    editing.earnings_applicable
                      ? "translate-x-8"
                      : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3 mt-4">
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {saving ? "Saving..." : "Save"}
            </button>
            <button
              onClick={handleCancel}
              className="flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
            >
              <X className="w-4 h-4" />
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="flex-1 overflow-auto rounded-lg border border-slate-700">
        <table className="w-full text-sm">
          <thead className="bg-slate-800 sticky top-0 z-10">
            <tr>
              {["Symbol", "Benchmark", "Sector", "Earnings", "Actions"].map(
                (h) => (
                  <th
                    key={h}
                    className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider"
                  >
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700/50">
            {mappings.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-12 text-center text-slate-500"
                >
                  No reference mappings yet. Click "Add Symbol" to get started.
                </td>
              </tr>
            ) : (
              mappings.map((m, idx) => (
                <tr
                  key={m.id}
                  className={`transition-colors hover:bg-slate-700/50 ${
                    idx % 2 === 0 ? "bg-slate-800/50" : "bg-slate-800/30"
                  }`}
                >
                  <td className="px-4 py-3 font-mono font-semibold text-slate-100">
                    {m.symbol}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-200">
                    {m.benchmark || "-"}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-200">
                    {m.sector || "-"}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded ${
                        m.earnings_applicable
                          ? "text-emerald-400 bg-emerald-400/10"
                          : "text-slate-400 bg-slate-400/10"
                      }`}
                    >
                      {m.earnings_applicable ? "Yes" : "No"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleEdit(m)}
                        disabled={editing !== null}
                        className="p-1.5 rounded-lg hover:bg-slate-600 text-slate-400 hover:text-slate-200 transition-colors disabled:opacity-30"
                        title="Edit"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(m.symbol)}
                        disabled={editing !== null}
                        className="p-1.5 rounded-lg hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition-colors disabled:opacity-30"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
