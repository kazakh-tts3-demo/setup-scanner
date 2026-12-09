import { useState } from "react";
import { Newspaper, Search, ExternalLink, Loader2 } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { NewsItem } from "../api/types";
import { useToast } from "../components/Toast";

export default function News() {
  const [symbol, setSymbol] = useState("");
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const { showToast } = useToast();

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = symbol.trim().toUpperCase();
    if (!trimmed) return;

    setLoading(true);
    setSearched(true);
    try {
      const { data } = await client.get<NewsItem[]>(`/news/${trimmed}`);
      setItems(data);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="p-6 h-full flex flex-col">
      {/* Header */}
      <div className="mb-4">
        <h2 className="text-xl font-semibold text-slate-100">News Feed</h2>
        <p className="text-sm text-slate-400">
          Recent headlines for any symbol
        </p>
      </div>

      {/* Search bar */}
      <form onSubmit={handleSearch} className="mb-6">
        <div className="flex items-center gap-3 max-w-lg">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              placeholder="Enter symbol (e.g. AAPL)"
              className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg pl-10 pr-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !symbol.trim()}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors shrink-0"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            {loading ? "Searching..." : "Search"}
          </button>
        </div>
      </form>

      {/* Loading state */}
      {loading && (
        <div className="flex-1 flex items-center justify-center">
          <div className="flex items-center gap-3 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin" />
            <span className="text-sm">Fetching headlines...</span>
          </div>
        </div>
      )}

      {/* Empty state: no search yet */}
      {!searched && !loading && (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <Newspaper className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <p className="text-slate-500 text-sm">
              Enter a symbol to see recent news
            </p>
          </div>
        </div>
      )}

      {/* Empty state: no results */}
      {searched && !loading && items.length === 0 && (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <Newspaper className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <p className="text-slate-500 text-sm">
              No headlines found for this symbol
            </p>
            <p className="text-slate-600 text-xs mt-1">
              Try a different symbol or check back later
            </p>
          </div>
        </div>
      )}

      {/* News cards */}
      {!loading && items.length > 0 && (
        <div className="flex-1 overflow-auto space-y-3">
          {items.map((item, idx) => (
            <a
              key={idx}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block bg-slate-800 rounded-lg border border-slate-700 p-4 hover:border-indigo-500/50 transition-colors group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-medium text-slate-100 group-hover:text-indigo-400 transition-colors line-clamp-2">
                    {item.headline}
                  </h3>
                  <div className="flex items-center gap-3 mt-2">
                    <span className="text-xs font-medium px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-400">
                      {item.source}
                    </span>
                    <span className="text-xs text-slate-500">
                      {formatDate(item.published_at)}
                    </span>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 text-slate-500 group-hover:text-indigo-400 transition-colors shrink-0 mt-0.5" />
              </div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
