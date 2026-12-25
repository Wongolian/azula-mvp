"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, Power, PowerOff, RotateCw } from "lucide-react";
import { formatMacDisplay } from "@/lib/mac";

/**
 * Crossfades between icon states with a subtle blur + scale transition.
 */
export function BlurIconCrossfade({
  activeKey,
  children,
  className = "",
}: {
  activeKey: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      key={activeKey}
      className={`animate-blur-icon inline-flex items-center justify-center ${className}`}
    >
      {children}
    </span>
  );
}

interface PowerActionGroupProps {
  disabled?: boolean;
  onAction: (action: "ON" | "OFF" | "REBOOT") => void | Promise<void>;
}

/**
 * Clean power control group:
 * - Idle: Full-width Power ON + 2-column Power OFF / Reboot.
 * - Armed: Smoothly expands into a full-width Pulse-to-Confirm button + full-width Cancel.
 */
export function PowerActionGroup({
  disabled = false,
  onAction,
}: PowerActionGroupProps) {
  const [armedAction, setArmedAction] = useState<"OFF" | "REBOOT" | null>(null);
  const groupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!armedAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setArmedAction(null);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (!groupRef.current?.contains(e.target as Node)) {
        setArmedAction(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [armedAction]);

  if (armedAction) {
    const isOff = armedAction === "OFF";
    return (
      <div ref={groupRef} className="animate-mask-reveal flex flex-col gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            const action = armedAction;
            setArmedAction(null);
            onAction(action);
          }}
          className={`rubber-press inline-flex w-full items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-semibold text-white disabled:opacity-40 ${
            isOff
              ? "animate-pulse-confirm-rose bg-rose-600 hover:bg-rose-500"
              : "animate-pulse-confirm-amber bg-amber-600 hover:bg-amber-500"
          }`}
        >
          {isOff ? (
            <PowerOff className="h-3.5 w-3.5" />
          ) : (
            <RotateCw className="h-3.5 w-3.5" />
          )}
          <span>{isOff ? "Confirm Power OFF" : "Confirm Reboot"}</span>
        </button>
        <button
          type="button"
          onClick={() => setArmedAction(null)}
          className="rubber-press inline-flex w-full items-center justify-center rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div ref={groupRef} className="flex flex-col gap-2">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onAction("ON")}
        className="rubber-press inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
      >
        <Power className="h-3.5 w-3.5" />
        Power ON
      </button>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setArmedAction("OFF")}
          className="rubber-press inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-40 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
        >
          <PowerOff className="h-3.5 w-3.5" />
          Power OFF
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setArmedAction("REBOOT")}
          className="rubber-press inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-40 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20"
        >
          <RotateCw className="h-3.5 w-3.5" />
          Reboot
        </button>
      </div>
    </div>
  );
}

/**
 * Displays a dash-formatted MAC address with click-to-copy and blurred icon crossfade.
 */
export function CopyMacButton({
  mac,
  className = "",
}: {
  mac: string | null | undefined;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const formatted = formatMacDisplay(mac);

  if (!formatted) {
    return <span className="font-mono text-[13px] text-zinc-500">—</span>;
  }

  return (
    <button
      type="button"
      title={`Copy ${formatted}`}
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(formatted).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      }}
      className={`rubber-press group inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 font-mono text-[13px] text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white ${className}`}
    >
      <span>{formatted}</span>
      <BlurIconCrossfade
        activeKey={copied ? "copied" : "copy"}
        className={
          copied
            ? "text-emerald-600 dark:text-emerald-400"
            : "text-zinc-400 opacity-70 transition group-hover:text-zinc-700 group-hover:opacity-100 dark:text-zinc-500 dark:group-hover:text-zinc-300"
        }
      >
        {copied ? (
          <Check className="h-3.5 w-3.5" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
      </BlurIconCrossfade>
    </button>
  );
}
