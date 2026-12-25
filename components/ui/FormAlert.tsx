"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";

interface FormAlertProps {
  message: string | null | undefined;
  variant?: "error" | "success";
}

export function FormAlert({ message, variant = "error" }: FormAlertProps) {
  if (!message) return null;
  const isError = variant === "error";

  return (
    <div
      role={isError ? "alert" : "status"}
      className={`animate-mask-reveal flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
        isError
          ? "border-rose-500/35 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200"
          : "border-emerald-500/35 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-200"
      }`}
    >
      {isError ? (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
      ) : (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
      )}
      <span>{message}</span>
    </div>
  );
}
