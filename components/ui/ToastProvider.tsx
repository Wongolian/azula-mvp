"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

type ToastVariant = "success" | "warning" | "error" | "info";

interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
  detail?: string;
  durationMs: number;
}

interface ToastContextValue {
  success: (message: string, detail?: string) => void;
  warning: (message: string, detail?: string) => void;
  error: (message: string, detail?: string) => void;
  info: (message: string, detail?: string) => void;
}

const DURATION_BY_VARIANT: Record<ToastVariant, number> = {
  success: 5500,
  info: 5500,
  warning: 7000,
  error: 8000,
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (variant: ToastVariant, message: string, detail?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const durationMs = DURATION_BY_VARIANT[variant];
      setToasts((prev) => [
        ...prev.slice(-2),
        { id, variant, message, detail, durationMs },
      ]);

      setTimeout(() => {
        dismiss(id);
      }, durationMs);
    },
    [dismiss]
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      success: (message, detail) => push("success", message, detail),
      warning: (message, detail) => push("warning", message, detail),
      error: (message, detail) => push("error", message, detail),
      info: (message, detail) => push("info", message, detail),
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-5 right-5 z-60 flex w-[420px] max-w-[calc(100vw-2rem)] flex-col gap-3"
      >
        {toasts.map((item) => {
          const isError = item.variant === "error";
          const isWarning = item.variant === "warning";
          const isSuccess = item.variant === "success";

          const borderAccent = isError
            ? "border-rose-300 border-l-rose-500 dark:border-rose-500/40 dark:border-l-rose-500"
            : isWarning
              ? "border-amber-300 border-l-amber-500 dark:border-amber-500/40 dark:border-l-amber-500"
              : isSuccess
                ? "border-emerald-300 border-l-emerald-500 dark:border-emerald-500/40 dark:border-l-emerald-500"
                : "border-zinc-200 border-l-blue-500 dark:border-zinc-700/80 dark:border-l-blue-500";

          const iconBg = isError
            ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
            : isWarning
              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
              : isSuccess
                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : "bg-blue-500/15 text-blue-600 dark:text-blue-400";

          const progressColor = isError
            ? "bg-rose-500"
            : isWarning
              ? "bg-amber-500"
              : isSuccess
                ? "bg-emerald-500"
                : "bg-blue-500";

          return (
            <div
              key={item.id}
              role={isError || isWarning ? "alert" : "status"}
              aria-live={isError ? "assertive" : "polite"}
              aria-atomic="true"
              className={`animate-rubber-in pointer-events-auto relative overflow-hidden rounded-xl border border-l-4 bg-white/95 p-4 text-zinc-950 shadow-2xl backdrop-blur-md dark:bg-zinc-900/95 dark:text-zinc-100 ${borderAccent}`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconBg}`}
                >
                  {isError ? (
                    <AlertCircle className="h-4 w-4" />
                  ) : isWarning ? (
                    <AlertTriangle className="h-4 w-4" />
                  ) : isSuccess ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : (
                    <Info className="h-4 w-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold leading-snug">
                    {item.message}
                  </p>
                  {item.detail && (
                    <p className="mt-1 text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {item.detail}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismiss(item.id)}
                  className="shrink-0 rounded-md p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div
                aria-hidden="true"
                style={{ animationDuration: `${item.durationMs}ms` }}
                className={`animate-toast-shrink absolute bottom-0 left-0 h-0.5 ${progressColor} opacity-80`}
              />
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
