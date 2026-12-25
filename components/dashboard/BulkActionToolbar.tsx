"use client";

import { Power, PowerOff, RotateCw } from "lucide-react";
import { Button } from "../ui/primitives";
import { MAX_BULK_SELECTION } from "./types";

interface BulkActionToolbarProps {
  selectedCount: number;
  disabled: boolean;
  onClear: () => void;
  onAction: (action: "ON" | "OFF" | "REBOOT") => void;
}

export function BulkActionToolbar({
  selectedCount,
  disabled,
  onClear,
  onAction,
}: BulkActionToolbarProps) {
  if (selectedCount === 0) return null;

  return (
    <div
      role="region"
      aria-label="Bulk outlet actions"
      className="animate-mask-reveal flex flex-wrap items-center justify-between gap-3 border-b border-blue-200 bg-blue-50/80 px-4 py-2.5 dark:border-blue-500/25 dark:bg-blue-500/10"
    >
      <div className="flex items-center gap-3">
        <span className="text-xs font-semibold text-blue-950 dark:text-blue-200">
          {selectedCount} of {MAX_BULK_SELECTION} max outlet
          {selectedCount === 1 ? "" : "s"} selected
        </span>
        <button
          type="button"
          onClick={onClear}
          className="text-xs font-medium text-blue-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-300"
        >
          Clear Selection
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onAction("ON")}
          className="border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
        >
          <Power className="h-3.5 w-3.5" aria-hidden="true" /> Power ON
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onAction("OFF")}
          className="border-rose-300 bg-white text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
        >
          <PowerOff className="h-3.5 w-3.5" aria-hidden="true" /> Power OFF
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onAction("REBOOT")}
          className="border-amber-300 bg-white text-amber-800 hover:bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20"
        >
          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" /> Reboot
        </Button>
      </div>
    </div>
  );
}
