"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  Edit3,
  ExternalLink,
  Power,
  RotateCw,
} from "lucide-react";
import {
  BlurIconCrossfade,
  CopyMacButton,
  PowerActionGroup,
} from "./ui/MotionPrimitives";

export interface PopoverOutletInfo {
  id: string;
  outletNumber: number;
  label: string;
  connectedDeviceName: string;
  connectedMac: string | null;
  status: string;
  pduId?: string;
  pduName?: string;
}

interface OutletControlPopoverProps {
  outlet: PopoverOutletInfo;
  disabled?: boolean;
  busy?: boolean;
  onPowerAction: (action: "ON" | "OFF" | "REBOOT") => Promise<void>;
  onEditMetadata: () => void;
}

export function OutletControlPopover({
  outlet,
  disabled = false,
  busy = false,
  onPowerAction,
  onEditMetadata,
}: OutletControlPopoverProps) {
  const popoverId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    flipUp: boolean;
  }>({ top: 0, left: 0, flipUp: false });

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const panelWidth = 304;
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < 280 && rect.top > 280;

    const left = Math.min(
      Math.max(12, rect.right - panelWidth),
      window.innerWidth - panelWidth - 12
    );
    const top = flipUp ? rect.top - 8 : rect.bottom + 8;

    setCoords({ top, left, flipUp });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close(true);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        panelRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      close(false);
    };

    const onScrollOrResize = () => {
      close(false);
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open, updatePosition, close]);

  async function handleAction(action: "ON" | "OFF" | "REBOOT") {
    close(false);
    await onPowerAction(action);
  }

  const displayLabel = outlet.label || `Outlet ${outlet.outletNumber}`;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || busy}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={(e) => {
          e.stopPropagation();
          if (open) {
            close(false);
          } else {
            updatePosition();
            setOpen(true);
          }
        }}
        className={`rubber-press inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:pointer-events-none disabled:opacity-50 ${
          open
            ? "border-blue-500/60 bg-blue-50 text-blue-700 dark:bg-blue-600/20 dark:text-blue-200"
            : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
        }`}
      >
        <BlurIconCrossfade activeKey={busy ? "busy" : open ? "open" : "idle"}>
          {busy ? (
            <RotateCw className="h-3.5 w-3.5 animate-spin text-blue-600 dark:text-blue-400" />
          ) : (
            <Power className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          )}
        </BlurIconCrossfade>
        <span>{busy ? "Working..." : "Controls"}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={panelRef}
            id={popoverId}
            role="dialog"
            aria-label={`Outlet controls for ${displayLabel}`}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              transform: coords.flipUp ? "translateY(-100%)" : undefined,
            }}
            className="animate-rubber-in z-50 flex w-[304px] max-w-[calc(100vw-24px)] flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 text-left shadow-2xl ring-1 ring-black/5 dark:border-zinc-700/80 dark:bg-zinc-900 dark:ring-black/50"
          >
            {/* Header */}
            <div className="animate-mask-reveal flex items-start justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-800">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    #{String(outlet.outletNumber).padStart(2, "0")}
                  </span>
                  <span className="truncate text-sm font-semibold text-zinc-950 dark:text-white">
                    {displayLabel}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {outlet.connectedDeviceName || "Unassigned device"}
                </p>
                {outlet.connectedMac && (
                  <div className="mt-1">
                    <CopyMacButton mac={outlet.connectedMac} className="-ml-1.5" />
                  </div>
                )}
              </div>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  outlet.status === "ON"
                    ? "border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                    : outlet.status === "OFF"
                      ? "border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                      : "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                }`}
              >
                {outlet.status}
              </span>
            </div>

            {/* Power Actions with Full-Width Pulse-to-Confirm */}
            <PowerActionGroup
              disabled={busy}
              onAction={(action) => handleAction(action)}
            />

            {/* Secondary Actions */}
            <div className="flex flex-col gap-1 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  close(false);
                  onEditMetadata();
                }}
                className="rubber-press flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <Edit3 className="h-3.5 w-3.5 text-zinc-400" />
                Edit Outlet Metadata
              </button>
              {outlet.pduId && (
                <Link
                  href={`/pdu/${outlet.pduId}`}
                  onClick={() => close(false)}
                  className="rubber-press flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  <span className="inline-flex items-center gap-2">
                    <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
                    Open Parent PDU
                  </span>
                  {outlet.pduName && (
                    <span className="max-w-28 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      {outlet.pduName}
                    </span>
                  )}
                </Link>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
