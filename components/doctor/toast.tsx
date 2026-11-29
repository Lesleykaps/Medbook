"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, X, AlertTriangle, Info } from "lucide-react";

type ToastTone = "success" | "error" | "info";
type Toast = { id: number; tone: ToastTone; message: string };

const ToastCtx = createContext<{
  show: (message: string, tone?: ToastTone) => void;
} | null>(null);

export function useToast() {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const show = useCallback((message: string, tone: ToastTone = "success") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id));
    }, 2800);
  }, []);

  const dismiss = (id: number) =>
    setToasts((t) => t.filter((x) => x.id !== id));

  return (
    <ToastCtx.Provider value={{ show }}>
      {children}
      <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-2 pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, x: 40, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              className="pointer-events-auto bg-white border border-stone-200 shadow-md rounded-md px-4 py-3 flex items-start gap-3 min-w-[280px] max-w-sm"
            >
              <ToneIcon tone={t.tone} />
              <p className="flex-1 text-sm text-slate-600">{t.message}</p>
              <button
                onClick={() => dismiss(t.id)}
                className="text-slate-600 hover:text-slate-900"
                aria-label="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

function ToneIcon({ tone }: { tone: ToastTone }) {
  if (tone === "success")
    return <CheckCircle2 className="w-5 h-5 text-teal-800 shrink-0 mt-0.5" />;
  if (tone === "error")
    return <AlertTriangle className="w-5 h-5 text-red-800 shrink-0 mt-0.5" />;
  return <Info className="w-5 h-5 text-sky-800 shrink-0 mt-0.5" />;
}
