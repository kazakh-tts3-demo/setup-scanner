import { useState, useEffect } from "react";
import { X, ChevronRight, ChevronLeft, Sparkles } from "lucide-react";

const STEPS = [
  {
    title: "Welcome to Setup Scanner!",
    description: "Let's take a quick tour of the key features to get you started with Wyckoff pattern detection.",
    target: "Dashboard",
  },
  {
    title: "Screener",
    description: "The screener automatically detects Wyckoff spring setups across your symbols. Filter by grade, direction, and status.",
    target: "Screener",
  },
  {
    title: "Chart Analysis",
    description: "Dive deep into any symbol with candlestick charts, drawing tools, indicators (SMA, RSI), and setup overlays.",
    target: "Chart",
  },
  {
    title: "Trade Journal",
    description: "Track your trades, monitor P&L, view equity curves, and analyze your performance with advanced statistics.",
    target: "Journal",
  },
  {
    title: "Settings & Data",
    description: "Import CSV data, fetch from providers, configure scan parameters, and manage your account in Settings.",
    target: "Settings",
  },
];

export default function OnboardingTour() {
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const done = localStorage.getItem("onboarding_complete");
    if (!done) {
      setVisible(true);
    }
  }, []);

  const dismiss = () => {
    setVisible(false);
    localStorage.setItem("onboarding_complete", "true");
  };

  const next = () => {
    if (step < STEPS.length - 1) setStep(step + 1);
    else dismiss();
  };

  const prev = () => {
    if (step > 0) setStep(step - 1);
  };

  if (!visible) return null;

  const current = STEPS[step];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-slate-800 border border-slate-600 rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden">
        <div className="bg-indigo-600/20 px-6 py-4 flex items-center gap-3">
          <Sparkles className="w-5 h-5 text-indigo-400" />
          <span className="text-sm font-medium text-indigo-300">Step {step + 1} of {STEPS.length}</span>
          <button onClick={dismiss} className="ml-auto p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5">
          <h3 className="text-lg font-semibold text-slate-100 mb-2">{current.title}</h3>
          <p className="text-sm text-slate-300 leading-relaxed">{current.description}</p>
        </div>

        <div className="px-6 py-4 border-t border-slate-700 flex items-center justify-between">
          <button
            onClick={dismiss}
            className="text-sm text-slate-400 hover:text-slate-200 transition-colors"
          >
            Skip Tour
          </button>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                onClick={prev}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm text-slate-300 hover:bg-slate-700 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" /> Previous
              </button>
            )}
            <button
              onClick={next}
              className="flex items-center gap-1 px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium text-white transition-colors"
            >
              {step === STEPS.length - 1 ? "Get Started" : "Next"} <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Progress dots */}
        <div className="flex justify-center gap-1.5 pb-4">
          {STEPS.map((_, i) => (
            <div key={i} className={`w-2 h-2 rounded-full transition-colors ${i === step ? "bg-indigo-400" : "bg-slate-600"}`} />
          ))}
        </div>
      </div>
    </div>
  );
}
