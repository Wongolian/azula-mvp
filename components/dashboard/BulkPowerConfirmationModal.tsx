"use client";

import { AlertTriangle, CheckCircle2, Loader2, X, XCircle } from "lucide-react";
import { getOutletStatusMeta } from "@/lib/ui-helpers";
import { Badge, Button, Modal, ModalHeader } from "../ui/primitives";
import type { BulkExecutionSummary, BulkSelectedOutletMeta } from "./types";

interface BulkPowerConfirmationModalProps {
  bulkAction: "ON" | "OFF" | "REBOOT" | null;
  selectedOutlets: BulkSelectedOutletMeta[];
  visibleOutletIds: Set<string>;
  submitting: boolean;
  executionSummary: BulkExecutionSummary | null;
  onRemoveSelected: (outletId: string) => void;
  onClearAll: () => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function BulkPowerConfirmationModal({
  bulkAction,
  selectedOutlets,
  visibleOutletIds,
  submitting,
  executionSummary,
  onRemoveSelected,
  onClearAll,
  onClose,
  onConfirm,
}: BulkPowerConfirmationModalProps) {
  const isOpen = Boolean(bulkAction) || Boolean(executionSummary);
  const safeClose = () => {
    if (!submitting) onClose();
  };

  const affectedPdus = Array.from(
    new Set(selectedOutlets.map((o) => o.pduName))
  ).sort();
  const hiddenCount = selectedOutlets.filter(
    (o) => !visibleOutletIds.has(o.id)
  ).length;
  const requiresDestructiveEmphasis =
    bulkAction === "OFF" || bulkAction === "REBOOT";

  const warningOrFailedItems = executionSummary
    ? executionSummary.results.filter((r) => !r.ok || Boolean(r.warning))
    : [];

  return (
    <Modal
      open={isOpen}
      onClose={safeClose}
      disableClose={submitting}
      maxWidthClass="max-w-xl"
    >
      {executionSummary ? (
        <>
          <ModalHeader
            title={`Bulk ${executionSummary.action} Results`}
            description="Review per-outlet command outcomes below."
            onClose={safeClose}
            disableClose={submitting}
          />
          <div className="flex flex-col gap-4 p-6">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-500/25 dark:bg-emerald-500/10">
                <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Succeeded
                </p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-emerald-800 dark:text-emerald-200">
                  {executionSummary.cleanSuccessCount}
                </p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/25 dark:bg-amber-500/10">
                <p className="text-[11px] font-medium uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  With Warnings
                </p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-amber-900 dark:text-amber-200">
                  {executionSummary.warningCount}
                </p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 dark:border-rose-500/25 dark:bg-rose-500/10">
                <p className="text-[11px] font-medium uppercase tracking-wider text-rose-700 dark:text-rose-300">
                  Failed
                </p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-rose-800 dark:text-rose-200">
                  {executionSummary.failedCount}
                </p>
              </div>
            </div>

            {warningOrFailedItems.length > 0 && (
              <div className="max-h-64 overflow-y-auto rounded-lg border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-zinc-950/70">
                <div className="flex flex-col gap-1.5">
                  {warningOrFailedItems.map((item) => (
                    <div
                      key={item.outletId}
                      className="flex items-start gap-2.5 rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900"
                    >
                      {item.ok ? (
                        <AlertTriangle
                          aria-hidden="true"
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500"
                        />
                      ) : (
                        <XCircle
                          aria-hidden="true"
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-zinc-950 dark:text-white">
                          #{String(item.outletNumber).padStart(2, "0")}{" "}
                          {item.label}
                          {item.pduName ? ` · ${item.pduName}` : ""}
                        </p>
                        <p className="mt-0.5 text-zinc-600 dark:text-zinc-400">
                          {item.ok ? item.warning : item.error}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <Button onClick={onClose}>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Done
              </Button>
            </div>
          </div>
        </>
      ) : (
        <>
          <ModalHeader
            title={`Confirm Bulk Power ${bulkAction}`}
            description={`Send ${bulkAction} command to ${selectedOutlets.length} selected outlet${selectedOutlets.length === 1 ? "" : "s"} across ${affectedPdus.length} PDU${affectedPdus.length === 1 ? "" : "s"}.`}
            onClose={safeClose}
            disableClose={submitting}
          />
          <div className="flex flex-col gap-4 p-6">
            {submitting && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-medium text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200"
              >
                <Loader2
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 animate-spin text-blue-600 dark:text-blue-400"
                />
                <span>
                  Sending {bulkAction} to {selectedOutlets.length} selected outlet
                  {selectedOutlets.length === 1 ? "" : "s"}… Selection is locked until complete.
                </span>
              </div>
            )}

            {requiresDestructiveEmphasis && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                />
                <span>
                  {bulkAction === "OFF"
                    ? "Powering OFF outlets will immediately cut power to the connected devices listed below."
                    : "Rebooting outlets will power-cycle all connected devices listed below."}
                </span>
              </div>
            )}

            {hiddenCount > 0 && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200">
                Note: <strong>{hiddenCount}</strong> selected outlet
                {hiddenCount === 1 ? " is" : "s are"} not shown on the current
                page or filter. Review the full list below before confirming.
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
              <span>
                PDUs:{" "}
                <strong className="font-medium text-zinc-950 dark:text-zinc-200">
                  {affectedPdus.slice(0, 4).join(", ")}
                  {affectedPdus.length > 4
                    ? ` +${affectedPdus.length - 4} more`
                    : ""}
                </strong>
              </span>
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  if (!submitting) onClearAll();
                }}
                className="font-medium text-rose-600 hover:underline disabled:pointer-events-none disabled:opacity-45 dark:text-rose-400"
              >
                Clear All
              </button>
            </div>

            <div className="max-h-60 overflow-y-auto rounded-lg border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-zinc-950/70">
              <div className="flex flex-col gap-1.5">
                {selectedOutlets.map((item) => {
                  const statusMeta = getOutletStatusMeta(item.status);
                  return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                          #{String(item.outletNumber).padStart(2, "0")}
                        </span>
                        <span className="truncate font-medium text-zinc-950 dark:text-white">
                          {item.label || `Outlet ${item.outletNumber}`}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {item.pduName}
                        {item.connectedDeviceName
                          ? ` · ${item.connectedDeviceName}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={statusMeta.variant}>
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                          aria-hidden="true"
                        />
                        {statusMeta.label}
                      </Badge>
                      <button
                        type="button"
                        disabled={submitting}
                        aria-label={`Remove outlet ${item.outletNumber} from selection`}
                        onClick={() => {
                          if (!submitting) onRemoveSelected(item.id);
                        }}
                        className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 disabled:pointer-events-none disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose} disabled={submitting}>
                Cancel
              </Button>
              <Button
                variant={requiresDestructiveEmphasis ? "danger" : "primary"}
                disabled={submitting || selectedOutlets.length === 0}
                onClick={onConfirm}
              >
                {submitting
                  ? "Executing…"
                  : `Confirm ${bulkAction} (${selectedOutlets.length})`}
              </Button>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}
