"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

type ToastVariant = "success" | "error" | "info";

interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
  detail?: string;
}

interface ToastContextValue {
  success: (message: string, detail?: string) => void;
  error: (message: string, detail?: string) => void;
  info: (message: string, detail?: string) => void;
}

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
      setToasts((prev) => [...prev.slice(-2), { id, variant, message, detail }]);

      // component.gallery rule: auto-dismiss info/success after 4.5s; never auto-dismiss errors
      if (variant !== "error") {
        setTimeout(() => {
          dismiss(id);
        }, 4500);
      }
    },
    [dismiss]
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      success: (message, detail) => push("success", message, detail),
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
        className="pointer-events-none fixed bottom-5 right-5 z-[60] flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      >
        {toasts.map((item) => {
          const isError = item.variant === "error";
          const isSuccess = item.variant === "success";

          return (
            <div
              key={item.id}
              role={isError ? "alert" : "status"}
              aria-live={isError ? "assertive" : "polite"}
              className={`animate-rubber-in pointer-events-auto flex items-start gap-3 rounded-xl border bg-white/95 p-3.5 shadow-2xl backdrop-blur-md dark:bg-zinc-900/95 ${
                isError
                  ? "border-rose-300 text-rose-950 dark:border-rose-500/40 dark:text-rose-100"
                  : isSuccess
                    ? "border-emerald-300 text-zinc-900 dark:border-emerald-500/35 dark:text-zinc-100"
                    : "border-zinc-200 text-zinc-900 dark:border-zinc-700/80 dark:text-zinc-100"
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {isError ? (
                  <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                ) : isSuccess ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Info className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium leading-snug">
                  {item.message}
                </p>
                {item.detail && (
                  <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                    {item.detail}
                  </p>
                )}
              </div>

              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(item.id)}
                className="shrink-0 rounded-md p-1 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
