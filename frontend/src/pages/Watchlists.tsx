import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Pencil, Trash2, X, List, Loader2 } from "lucide-react";
import client from "../api/client";
import type { Watchlist } from "../api/types";

export default function Watchlists() {
  const [watchlists, setWatchlists] = useState<Watchlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formSymbols, setFormSymbols] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();

  const fetchWatchlists = async () => {
    setLoading(true);
    try {
      const { data } = await client.get<Watchlist[]>("/watchlists");
      setWatchlists(data);
    } catch {
      setWatchlists([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWatchlists();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setFormName("");
    setFormSymbols("");
    setShowModal(true);
  };

  const openEdit = (wl: Watchlist) => {
    setEditingId(wl.id);
    setFormName(wl.name);
    setFormSymbols(wl.symbols.join(", "));
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const symbols = formSymbols
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);

      if (editingId) {
        await client.put(`/watchlists/${editingId}`, {
          name: formName,
          symbols,
        });
      } else {
        await client.post("/watchlists", { name: formName, symbols });
      }

      setShowModal(false);
      setFormName("");
      setFormSymbols("");
      setEditingId(null);
      fetchWatchlists();
    } catch {
      // Handle error silently
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await client.delete(`/watchlists/${deleteId}`);
      setDeleteId(null);
      fetchWatchlists();
    } catch {
      // Handle error silently
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">Watchlists</h2>
          <p className="text-sm text-slate-400">
            Organize symbols into watchlists
          </p>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium text-white transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Watchlist
        </button>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="flex items-center gap-2 text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-sm">Loading watchlists...</span>
          </div>
        </div>
      ) : watchlists.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <List className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <p className="text-slate-500 text-sm">No watchlists yet</p>
            <p className="text-slate-600 text-xs mt-1">
              Click "New Watchlist" to create one
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 overflow-auto">
          {watchlists.map((wl) => (
            <div
              key={wl.id}
              className="bg-slate-800 rounded-lg border border-slate-700 p-5"
            >
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-100">
                    {wl.name}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {wl.symbols.length} symbol
                    {wl.symbols.length !== 1 ? "s" : ""}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEdit(wl)}
                    className="p-1.5 rounded hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors"
                    title="Edit"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setDeleteId(wl.id)}
                    className="p-1.5 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition-colors"
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {wl.symbols.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {wl.symbols.map((symbol) => (
                    <button
                      key={symbol}
                      onClick={() => navigate(`/chart/${symbol}`)}
                      className="font-mono text-xs font-medium px-2.5 py-1 rounded bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/20 transition-colors"
                    >
                      {symbol}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No symbols added</p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-slate-800 rounded-lg shadow-xl border border-slate-700 w-full max-w-lg mx-4">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700">
              <h3 className="text-lg font-semibold text-slate-100">
                {editingId ? "Edit Watchlist" : "New Watchlist"}
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-1 rounded hover:bg-slate-700 text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Name
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  placeholder="My Watchlist"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Symbols (comma-separated)
                </label>
                <textarea
                  value={formSymbols}
                  onChange={(e) => setFormSymbols(e.target.value)}
                  rows={3}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500 resize-none"
                  placeholder="AAPL, MSFT, GOOGL, TSLA"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
                >
                  {submitting
                    ? "Saving..."
                    : editingId
                    ? "Update Watchlist"
                    : "Create Watchlist"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteId && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-slate-800 rounded-lg shadow-xl border border-slate-700 w-full max-w-sm mx-4 p-6">
            <h3 className="text-lg font-semibold text-slate-100 mb-2">
              Delete Watchlist
            </h3>
            <p className="text-sm text-slate-400 mb-6">
              Are you sure you want to delete this watchlist? This action cannot
              be undone.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setDeleteId(null)}
                className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
