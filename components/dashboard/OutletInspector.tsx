"use client";

import Link from "next/link";
import { Check, Edit3, ExternalLink, X } from "lucide-react";
import type { AccessibleOutletRow } from "@/lib/authz";
import {
  DEFAULT_OUTLET_MAC_DISPLAY,
  formatMacDisplay,
  formatMacInput,
} from "@/lib/mac";
import { getOutletStatusMeta } from "@/lib/ui-helpers";
import { FormAlert } from "../ui/FormAlert";
import { FormField, TextInput } from "../ui/FormFields";
import { CopyMacButton, PowerActionGroup } from "../ui/MotionPrimitives";
import { Badge, Button } from "../ui/primitives";
import { ROLE_BADGE } from "./types";

interface OutletInspectorProps {
  outlet: AccessibleOutletRow;
  busy: boolean;
  editOpen: boolean;
  onToggleEdit: () => void;
  inspLabel: string;
  onInspLabelChange: (v: string) => void;
  inspDevice: string;
  onInspDeviceChange: (v: string) => void;
  inspMac: string;
  onInspMacChange: (v: string) => void;
  inspectorError: string | null;
  savingEdit: boolean;
  onPowerAction: (action: "ON" | "OFF" | "REBOOT") => void;
  onSaveMetadata: () => void;
  onClose: () => void;
}

export function OutletInspector({
  outlet,
  busy,
  editOpen,
  onToggleEdit,
  inspLabel,
  onInspLabelChange,
  inspDevice,
  onInspDeviceChange,
  inspMac,
  onInspMacChange,
  inspectorError,
  savingEdit,
  onPowerAction,
  onSaveMetadata,
  onClose,
}: OutletInspectorProps) {
  const canControl =
    outlet.effectiveRole === "outlet_power" ||
    outlet.effectiveRole === "pdu_power";
  const statusMeta = getOutletStatusMeta(outlet.status);

  return (
    <aside
      aria-label={`Outlet ${outlet.outletNumber} details`}
      className="animate-mask-reveal h-fit border-t border-zinc-200 bg-zinc-50/40 p-5 xl:sticky xl:top-16 xl:w-[370px] xl:shrink-0 xl:border-t-0 dark:border-zinc-800/80 dark:bg-zinc-950/35"
    >
      <div className="flex items-start justify-between gap-2 border-b border-zinc-200 pb-4 dark:border-zinc-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Badge variant="neutral" className="font-mono">
              #{String(outlet.outletNumber).padStart(2, "0")}
            </Badge>
            <Badge variant={statusMeta.variant}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                aria-hidden="true"
              />
              {statusMeta.label}
            </Badge>
            <Badge variant={ROLE_BADGE[outlet.effectiveRole] ?? "neutral"}>
              {outlet.effectiveRole}
            </Badge>
          </div>
          <h3 className="mt-2 truncate text-sm font-semibold text-zinc-950 dark:text-white">
            {outlet.label || `Outlet ${outlet.outletNumber}`}
          </h3>
          <Link
            href={`/pdu/${outlet.pduId}`}
            className="mt-0.5 inline-flex items-center gap-1 text-xs text-blue-600 hover:underline dark:text-blue-400"
          >
            {outlet.pduName}
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-zinc-800 dark:hover:text-white"
          aria-label="Close outlet inspector"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-3 text-xs">
        <div>
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Connected device
          </span>
          <p className="mt-0.5 font-medium text-zinc-900 dark:text-zinc-200">
            {outlet.connectedDeviceName || "Unassigned"}
          </p>
        </div>
        <div>
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            MAC address
          </span>
          <div className="mt-0.5">
            {outlet.connectedMac ? (
              <CopyMacButton mac={formatMacDisplay(outlet.connectedMac)} />
            ) : (
              <span className="text-zinc-500">—</span>
            )}
          </div>
        </div>
      </div>

      {canControl && (
        <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <p className="mb-2.5 text-xs font-medium text-zinc-600 dark:text-zinc-300">
            Power control
          </p>
          <PowerActionGroup
            disabled={busy}
            onAction={onPowerAction}
          />
        </div>
      )}

      {canControl && (
        <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <button
            type="button"
            onClick={onToggleEdit}
            aria-expanded={editOpen}
            className="flex w-full items-center justify-between text-xs font-medium text-zinc-700 transition-colors hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-zinc-300 dark:hover:text-white"
          >
            <span className="inline-flex items-center gap-1.5">
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit Outlet Metadata
            </span>
            <span className="text-[11px] text-zinc-500">
              {editOpen ? "Collapse" : "Expand"}
            </span>
          </button>

          {editOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSaveMetadata();
              }}
              className="animate-mask-reveal mt-3 flex flex-col gap-3"
            >
              {inspectorError && (
                <FormAlert message={inspectorError} variant="error" />
              )}

              <FormField id="insp-outlet-label" label="Outlet Label">
                <TextInput
                  id="insp-outlet-label"
                  value={inspLabel}
                  onChange={(e) => onInspLabelChange(e.target.value)}
                />
              </FormField>

              <FormField id="insp-outlet-device" label="Connected Device">
                <TextInput
                  id="insp-outlet-device"
                  value={inspDevice}
                  onChange={(e) => onInspDeviceChange(e.target.value)}
                />
              </FormField>

              <FormField
                id="insp-outlet-mac"
                label="MAC Address"
                labelAction={
                  <button
                    type="button"
                    onClick={() => onInspMacChange(DEFAULT_OUTLET_MAC_DISPLAY)}
                    className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Reset Default
                  </button>
                }
              >
                <TextInput
                  id="insp-outlet-mac"
                  mono
                  value={inspMac}
                  onChange={(e) => onInspMacChange(formatMacInput(e.target.value))}
                  placeholder="11-22-33-44-55-66"
                />
              </FormField>

              <div className="flex justify-end">
                <Button type="submit" size="sm" disabled={savingEdit}>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingEdit ? "Saving…" : "Save Changes"}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </aside>
  );
}
