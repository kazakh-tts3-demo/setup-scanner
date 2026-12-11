import { useState, useEffect, useMemo } from "react";
import { ChevronLeft, ChevronRight, Landmark } from "lucide-react";
import client, { getErrorMessage } from "../api/client";
import type { EconEvent } from "../api/types";
import { useToast } from "../components/Toast";

const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthNames = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export default function EconCalendar() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [events, setEvents] = useState<EconEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const { showToast } = useToast();

  useEffect(() => {
    setLoading(true);
    client
      .get<EconEvent[]>("/econ-calendar", { params: { year, month } })
      .then(({ data }) => setEvents(data))
      .catch((err) => {
        showToast(getErrorMessage(err), "error");
        setEvents([]);
      })
      .finally(() => setLoading(false));
  }, [year, month]);

  const prevMonth = () => {
    if (month === 1) {
      setMonth(12);
      setYear(year - 1);
    } else {
      setMonth(month - 1);
    }
    setSelectedDate(null);
  };

  const nextMonth = () => {
    if (month === 12) {
      setMonth(1);
      setYear(year + 1);
    } else {
      setMonth(month + 1);
    }
    setSelectedDate(null);
  };

  const calendarDays = useMemo(() => {
    const firstDay = new Date(year, month - 1, 1);
    const lastDay = new Date(year, month, 0);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const totalDays = lastDay.getDate();

    const days: Array<{
      date: string;
      day: number;
      isCurrentMonth: boolean;
      isToday: boolean;
      events: EconEvent[];
    }> = [];

    for (let i = -startOffset; i < 42 - startOffset; i++) {
      const d = new Date(year, month - 1, 1 + i);
      const dateStr = d.toISOString().split("T")[0];
      const isCurrentMonth = d.getMonth() === month - 1;
      const isToday = dateStr === now.toISOString().split("T")[0];
      const dayEvents = events.filter((e) => e.date === dateStr);

      if (i >= 0 && i < totalDays) {
        days.push({
          date: dateStr,
          day: d.getDate(),
          isCurrentMonth: true,
          isToday,
          events: dayEvents,
        });
      } else if (i < 0 || i >= totalDays) {
        days.push({
          date: dateStr,
          day: d.getDate(),
          isCurrentMonth: false,
          isToday,
          events: dayEvents,
        });
      }
    }

    return days.slice(0, Math.ceil(days.length / 7) * 7);
  }, [year, month, events]);

  const selectedEvents = selectedDate
    ? events.filter((e) => e.date === selectedDate)
    : [];

  return (
    <div className="p-3 sm:p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Economic Calendar
          </h2>
          <p className="text-sm text-slate-400">
            FOMC, CPI, jobs, and market-moving events
          </p>
        </div>
      </div>

      {/* Month Navigation */}
      <div className="flex items-center justify-center gap-4 mb-4">
        <button
          onClick={prevMonth}
          className="p-2 rounded-lg hover:bg-slate-700 text-slate-400 transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h3 className="text-lg font-semibold text-slate-100 w-48 text-center">
          {monthNames[month - 1]} {year}
        </h3>
        <button
          onClick={nextMonth}
          className="p-2 rounded-lg hover:bg-slate-700 text-slate-400 transition-colors"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 flex gap-4 overflow-hidden">
        {/* Calendar Grid */}
        <div className="flex-1">
          {/* Day headers */}
          <div className="grid grid-cols-7 mb-1">
            {dayNames.map((d) => (
              <div
                key={d}
                className="text-center text-xs font-medium text-slate-500 py-2"
              >
                {d}
              </div>
            ))}
          </div>

          {/* Calendar cells */}
          <div className="grid grid-cols-7 gap-px bg-slate-700 rounded-lg overflow-hidden">
            {calendarDays.map((day, idx) => (
              <div
                key={idx}
                onClick={() => day.isCurrentMonth && setSelectedDate(day.date)}
                className={`min-h-[80px] p-1.5 cursor-pointer transition-colors ${
                  day.isCurrentMonth
                    ? selectedDate === day.date
                      ? "bg-indigo-900/40"
                      : "bg-slate-800 hover:bg-slate-750"
                    : "bg-slate-800/50"
                } ${day.isToday ? "ring-1 ring-inset ring-indigo-400" : ""}`}
              >
                <span
                  className={`text-xs font-medium ${
                    day.isCurrentMonth
                      ? day.isToday
                        ? "text-indigo-400"
                        : "text-slate-300"
                      : "text-slate-600"
                  }`}
                >
                  {day.day}
                </span>
                <div className="mt-1 space-y-0.5">
                  {day.events.slice(0, 3).map((evt, i) => (
                    <div
                      key={i}
                      className={`text-[9px] leading-tight px-1 py-0.5 rounded truncate ${
                        evt.importance === "high"
                          ? "bg-red-500/20 text-red-400"
                          : "bg-yellow-500/20 text-yellow-400"
                      }`}
                    >
                      {evt.name}
                    </div>
                  ))}
                  {day.events.length > 3 && (
                    <span className="text-[9px] text-slate-500">
                      +{day.events.length - 3} more
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Detail Panel */}
        <div className="w-72 shrink-0 bg-slate-800 rounded-lg border border-slate-700 p-4 overflow-y-auto hidden lg:block">
          <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-3">
            {selectedDate
              ? new Date(selectedDate + "T12:00:00").toLocaleDateString(
                  "en-US",
                  { weekday: "long", month: "long", day: "numeric" }
                )
              : "Select a day"}
          </h3>
          {selectedDate && selectedEvents.length === 0 && (
            <p className="text-sm text-slate-500">No events on this day</p>
          )}
          <div className="space-y-3">
            {selectedEvents.map((evt, i) => (
              <div
                key={i}
                className={`rounded-lg p-3 border ${
                  evt.importance === "high"
                    ? "bg-red-500/5 border-red-500/30"
                    : "bg-yellow-500/5 border-yellow-500/30"
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <Landmark className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-sm font-semibold text-slate-100">
                    {evt.name}
                  </span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded uppercase font-medium ${
                      evt.importance === "high"
                        ? "bg-red-500/20 text-red-400"
                        : "bg-yellow-500/20 text-yellow-400"
                    }`}
                  >
                    {evt.importance}
                  </span>
                </div>
                <p className="text-xs text-slate-400">{evt.description}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
