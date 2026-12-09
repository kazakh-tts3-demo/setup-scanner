import { useState, useEffect } from "react";
import { Bell, Save, Send, Loader2 } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { AlertConfig } from "../api/types";
import { useToast } from "../components/Toast";

export default function Alerts() {
  const [config, setConfig] = useState<AlertConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [chatId, setChatId] = useState("");
  const [minimumGrade, setMinimumGrade] = useState("B");
  const [enabled, setEnabled] = useState(true);
  const { showToast } = useToast();

  const fetchConfig = async () => {
    setLoading(true);
    try {
      const { data } = await client.get<AlertConfig>("/alerts/config");
      setConfig(data);
      setChatId(data.telegram_chat_id || "");
      setMinimumGrade(data.minimum_grade);
      setEnabled(data.enabled);
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await client.put<AlertConfig>("/alerts/config", {
        telegram_chat_id: chatId || null,
        minimum_grade: minimumGrade,
        enabled,
      });
      setConfig(data);
      showToast("Alert config saved successfully", "success");
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      await client.post("/alerts/test");
      showToast("Test alert sent successfully", "success");
    } catch (err) {
      showToast(getErrorMessage(err), "error");
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 h-full flex items-center justify-center">
        <div className="flex items-center gap-2 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm">Loading alert config...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 h-full overflow-auto">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Page Header */}
        <div>
          <h2 className="text-xl font-semibold text-slate-100">Alerts</h2>
          <p className="text-sm text-slate-400">
            Configure Telegram notifications for setup alerts
          </p>
        </div>

        {/* Alert Config Card */}
        <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Bell className="w-5 h-5 text-indigo-400" />
            <h3 className="text-lg font-semibold text-slate-100">
              Alert Configuration
            </h3>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Telegram Chat ID
              </label>
              <input
                type="text"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                placeholder="e.g. 123456789 or -100123456789"
              />
              <p className="text-xs text-slate-500 mt-1">
                Send /start to @userinfobot on Telegram to get your chat ID
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Minimum Grade
                </label>
                <select
                  value={minimumGrade}
                  onChange={(e) => setMinimumGrade(e.target.value)}
                  className="w-full bg-slate-700 text-slate-200 text-sm rounded-lg px-3 py-2 border border-slate-600 focus:outline-none focus:border-indigo-500"
                >
                  <option value="B">B</option>
                  <option value="A">A</option>
                  <option value="A+">A+</option>
                </select>
                <p className="text-xs text-slate-500 mt-1">
                  Only alert on setups graded at or above this level
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Alerts Enabled
                </label>
                <button
                  type="button"
                  onClick={() => setEnabled(!enabled)}
                  className={`relative inline-flex h-9 w-16 items-center rounded-full transition-colors ${
                    enabled ? "bg-indigo-600" : "bg-slate-600"
                  }`}
                >
                  <span
                    className={`inline-block h-7 w-7 transform rounded-full bg-white transition-transform ${
                      enabled ? "translate-x-8" : "translate-x-1"
                    }`}
                  />
                </button>
                <p className="text-xs text-slate-500 mt-1">
                  {enabled ? "Alerts are active" : "Alerts are paused"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg text-sm font-medium text-white transition-colors"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                {saving ? "Saving..." : "Save Config"}
              </button>

              <button
                type="button"
                onClick={handleTest}
                disabled={testing || !chatId}
                className="flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 rounded-lg text-sm text-slate-300 transition-colors"
              >
                {testing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {testing ? "Sending..." : "Send Test"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
