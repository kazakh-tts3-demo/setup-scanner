import { useState, useEffect, useRef, useCallback } from "react";
import { Plus, Trash2, FileText, Save } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { SymbolNote } from "../api/types";
import { useToast } from "../components/Toast";

export default function Notes() {
  const [notes, setNotes] = useState<SymbolNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState("");
  const [saving, setSaving] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newSymbol, setNewSymbol] = useState("");
  const { showToast } = useToast();
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();

  const fetchNotes = async () => {
    try {
      const { data } = await client.get<SymbolNote[]>("/notes");
      setNotes(data);
    } catch {
      setNotes([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotes();
  }, []);

  const selectNote = (symbol: string) => {
    const note = notes.find((n) => n.symbol === symbol);
    if (note) {
      setSelected(symbol);
      setTitle(note.title);
      setContent(note.content);
      setTags(note.tags?.join(", ") || "");
    }
  };

  const saveNote = useCallback(async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await client.put(`/notes/${selected}`, {
        title,
        content,
        tags: tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });
      fetchNotes();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }, [selected, title, content, tags]);

  const autoSave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => saveNote(), 2000);
  }, [saveNote]);

  const handleCreateNote = async () => {
    if (!newSymbol.trim()) return;
    try {
      await client.put(`/notes/${newSymbol.toUpperCase()}`, {
        title: `${newSymbol.toUpperCase()} Notes`,
        content: "",
        tags: [],
      });
      setShowNew(false);
      setNewSymbol("");
      await fetchNotes();
      setSelected(newSymbol.toUpperCase());
      setTitle(`${newSymbol.toUpperCase()} Notes`);
      setContent("");
      setTags("");
      showToast("Note created", "success");
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  const handleDelete = async (symbol: string) => {
    try {
      await client.delete(`/notes/${symbol}`);
      showToast("Note deleted", "success");
      if (selected === symbol) {
        setSelected(null);
        setTitle("");
        setContent("");
        setTags("");
      }
      fetchNotes();
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    }
  };

  const selectedNote = notes.find((n) => n.symbol === selected);

  return (
    <div className="p-3 sm:p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">Symbol Notes</h2>
          <p className="text-sm text-slate-400">Research and thesis tracking</p>
        </div>
        <button
          onClick={() => setShowNew(true)}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium text-white transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Note
        </button>
      </div>

      <div className="flex-1 flex gap-4 overflow-hidden">
        {/* Left sidebar - symbol list */}
        <div className="w-48 shrink-0 bg-slate-800 rounded-lg border border-slate-700 overflow-y-auto">
          {loading ? (
            <p className="p-4 text-sm text-slate-400">Loading...</p>
          ) : notes.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">No notes yet</p>
          ) : (
            notes.map((note) => (
              <div
                key={note.symbol}
                onClick={() => selectNote(note.symbol)}
                className={`flex items-center justify-between px-3 py-2.5 cursor-pointer border-b border-slate-700/50 transition-colors ${
                  selected === note.symbol
                    ? "bg-indigo-500/20 text-indigo-400"
                    : "text-slate-300 hover:bg-slate-700/50"
                }`}
              >
                <div>
                  <p className="font-mono font-semibold text-sm">{note.symbol}</p>
                  <p className="text-[10px] text-slate-500 truncate w-28">
                    {note.title}
                  </p>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(note.symbol);
                  }}
                  className="p-1 rounded hover:bg-red-500/20 text-slate-500 hover:text-red-400 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Right panel - editor */}
        <div className="flex-1 bg-slate-800 rounded-lg border border-slate-700 p-4 flex flex-col">
          {selected ? (
            <>
              <div className="flex items-center gap-3 mb-3">
                <FileText className="w-5 h-5 text-indigo-400" />
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    autoSave();
                  }}
                  className="flex-1 bg-slate-700 text-slate-100 font-semibold rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  placeholder="Note title..."
                />
                <button
                  onClick={saveNote}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-lg text-sm font-medium text-white transition-colors disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {saving ? "Saving..." : "Save"}
                </button>
              </div>
              <div className="mb-3">
                <input
                  type="text"
                  value={tags}
                  onChange={(e) => {
                    setTags(e.target.value);
                    autoSave();
                  }}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-1.5 border border-slate-600 focus:outline-none focus:border-indigo-500"
                  placeholder="Tags (comma-separated): wyckoff, accumulation, tech"
                />
              </div>
              <textarea
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  autoSave();
                }}
                className="flex-1 bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500 resize-none"
                placeholder="Write your thesis, observations, and research notes..."
              />
              {selectedNote && (
                <p className="text-[10px] text-slate-500 mt-2">
                  Last updated:{" "}
                  {new Date(selectedNote.updated_at).toLocaleString()}
                </p>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-slate-500">
              <div className="text-center">
                <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>Select a symbol or create a new note</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* New Note Modal */}
      {showNew && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-slate-800 rounded-lg shadow-xl border border-slate-700 w-full max-w-sm mx-4 p-6">
            <h3 className="text-lg font-semibold text-slate-100 mb-4">
              New Note
            </h3>
            <input
              type="text"
              value={newSymbol}
              onChange={(e) => setNewSymbol(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleCreateNote()}
              className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500 mb-4"
              placeholder="Symbol (e.g., AAPL)"
              autoFocus
            />
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowNew(false)}
                className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm text-slate-300 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateNote}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium text-white transition-colors"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
