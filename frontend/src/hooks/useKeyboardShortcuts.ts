import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";

export function useKeyboardShortcuts() {
  const [showHelp, setShowHelp] = useState(false);
  const navigate = useNavigate();

  const closeHelp = useCallback(() => setShowHelp(false), []);
  const toggleHelp = useCallback(() => setShowHelp((v) => !v), []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const tag = target.tagName.toLowerCase();
      const isInput = tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;

      // Escape always works -- close modals / help overlay
      if (e.key === "Escape") {
        setShowHelp(false);
        return;
      }

      // Skip shortcuts when user is typing in a form field
      if (isInput) return;

      // Alt+key shortcuts work regardless
      if (e.altKey) {
        switch (e.key.toLowerCase()) {
          case "d":
            e.preventDefault();
            navigate("/");
            return;
          case "s":
            e.preventDefault();
            navigate("/screener");
            return;
          case "c":
            e.preventDefault();
            navigate("/chart");
            return;
          case "j":
            e.preventDefault();
            navigate("/journal");
            return;
        }
      }

      // Number key shortcuts (without modifiers)
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        switch (e.key) {
          case "1":
            navigate("/");
            return;
          case "2":
            navigate("/screener");
            return;
          case "3":
            navigate("/chart");
            return;
          case "4":
            navigate("/journal");
            return;
          case "?":
            toggleHelp();
            return;
        }
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [navigate, toggleHelp]);

  return { showHelp, closeHelp, toggleHelp };
}
