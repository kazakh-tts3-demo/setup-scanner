import { useEffect, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { CalendarDay } from "../api/types";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function Calendar() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [days, setDays] = useState<CalendarDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await client.get("/calendar", { params: { year, month } });
      setDays(data);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [year, month]);

  const prev = () => {
    if (month === 1) { setYear(year - 1); setMonth(12); }
    else setMonth(month - 1);
  };
  const next = () => {
    if (month === 12) { setYear(year + 1); setMonth(1); }
    else setMonth(month + 1);
  };

  const dayMap = new Map(days.map((d) => [d.date, d]));

  const firstDay = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <CalendarDays className="w-6 h-6" /> Trading Calendar
        </h1>
        <div className="flex items-center gap-3">
          <button onClick={prev} className="p-1.5 hover:bg-gray-200 dark:hover:bg-slate-700 rounded"><ChevronLeft className="w-5 h-5" /></button>
          <span className="text-lg font-semibold min-w-[180px] text-center">{MONTHS[month - 1]} {year}</span>
          <button onClick={next} className="p-1.5 hover:bg-gray-200 dark:hover:bg-slate-700 rounded"><ChevronRight className="w-5 h-5" /></button>
        </div>
      </div>

      {error && <div className="bg-red-500/10 text-red-400 p-3 rounded">{error}</div>}

      <div className="bg-white dark:bg-slate-800 rounded-lg shadow overflow-hidden">
        <div className="grid grid-cols-7">
          {WEEKDAYS.map((w) => (
            <div key={w} className="p-2 text-center text-xs font-medium text-gray-500 dark:text-slate-400 bg-gray-50 dark:bg-slate-700 border-b border-gray-100 dark:border-slate-600">{w}</div>
          ))}
          {cells.map((day, i) => {
            if (day === null) return <div key={`e-${i}`} className="p-2 min-h-[80px] border-b border-r border-gray-100 dark:border-slate-700" />;
            const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
            const info = dayMap.get(dateStr);
            return (
              <div key={day} className="p-2 min-h-[80px] border-b border-r border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/50 transition-colors">
                <div className="text-xs text-gray-500 dark:text-slate-400">{day}</div>
                {info && (
                  <div className="mt-1 space-y-0.5">
                    <div className={`text-xs font-semibold ${info.pnl >= 0 ? "text-green-400" : "text-red-400"}`}>
                      {info.pnl >= 0 ? "+" : ""}{info.pnl.toFixed(0)}
                    </div>
                    {info.entries > 0 && <div className="text-[10px] text-blue-400">{info.entries} entry</div>}
                    {info.exits > 0 && <div className="text-[10px] text-orange-400">{info.exits} exit</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
