import { X } from "lucide-react";
import { useEffect, useRef } from "react";

interface ShortcutsHelpProps {
  onClose: () => void;
}

const shortcuts = [
  { keys: ["1", "Alt+D"], action: "Go to Dashboard" },
  { keys: ["2", "Alt+S"], action: "Go to Screener" },
  { keys: ["3", "Alt+C"], action: "Go to Chart" },
  { keys: ["4", "Alt+J"], action: "Go to Journal" },
  { keys: ["Esc"], action: "Close modal / overlay" },
  { keys: ["?"], action: "Toggle this help" },
];

export default function ShortcutsHelp({ onClose }: ShortcutsHelpProps) {
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
      onClick={(e) => {
        if (e.target === overlayRef.current) onClose();
      }}
    >
      <div className="bg-slate-800 rounded-lg shadow-xl border border-slate-700 w-full max-w-md mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700">
          <h3 className="text-lg font-semibold text-slate-100">
            Keyboard Shortcuts
          </h3>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-700 text-slate-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          <div className="space-y-3">
            {shortcuts.map((shortcut) => (
              <div
                key={shortcut.action}
                className="flex items-center justify-between"
              >
                <span className="text-sm text-slate-300">{shortcut.action}</span>
                <div className="flex items-center gap-2">
                  {shortcut.keys.map((key) => (
                    <kbd
                      key={key}
                      className="px-2 py-1 text-xs font-mono font-medium text-slate-300 bg-slate-700 border border-slate-600 rounded"
                    >
                      {key}
                    </kbd>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
