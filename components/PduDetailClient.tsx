"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  RefreshCw,
  Search,
} from "lucide-react";
import type { AccessRole, OutletWithRole, PublicPdu } from "@/lib/authz";
import {
  DEFAULT_OUTLET_MAC_DISPLAY,
  formatMacDisplay,
  formatMacInput,
} from "@/lib/mac";
import { OutletControlPopover } from "./OutletControlPopover";
import { FormAlert } from "./ui/FormAlert";
import { FormField, TextInput } from "./ui/FormFields";
import { CopyMacButton } from "./ui/MotionPrimitives";
import { useToast } from "./ui/ToastProvider";
import { Button, Modal, ModalHeader } from "./ui/primitives";

interface PduDetailClientProps {
  initialPdu: PublicPdu;
  effectivePduRole: AccessRole;
  initialOutlets: OutletWithRole[];
}

export function PduDetailClient({
  initialPdu,
  effectivePduRole,
  initialOutlets,
}: PduDetailClientProps) {
  const [pdu] = useState(initialPdu);
  const [outlets, setOutlets] = useState<OutletWithRole[]>(initialOutlets);
  const [filter, setFilter] = useState("");
  const [busyOutletId, setBusyOutletId] = useState<string | null>(null);
  const [pduRebootOpen, setPduRebootOpen] = useState(false);
  const [pduRebooting, setPduRebooting] = useState(false);
  const [polling, setPolling] = useState(false);
  const toast = useToast();

  const [editingOutlet, setEditingOutlet] = useState<OutletWithRole | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editDevice, setEditDevice] = useState("");
  const [editMac, setEditMac] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const canRebootPdu = effectivePduRole === "pdu_power";

  const filteredOutlets = outlets.filter((o) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    const qHex = q.replace(/[:.\-\s]/g, "");
    const macHex = (o.connectedMac ?? "").replace(/[:.\-\s]/g, "").toLowerCase();
    return (
      String(o.outletNumber).includes(q) ||
      o.label.toLowerCase().includes(q) ||
      o.connectedDeviceName.toLowerCase().includes(q) ||
      (o.connectedMac ?? "").toLowerCase().includes(q) ||
      (qHex.length >= 2 && macHex.includes(qHex))
    );
  });

  function openEditModal(outlet: OutletWithRole) {
    setEditingOutlet(outlet);
    setEditLabel(outlet.label);
    setEditDevice(outlet.connectedDeviceName);
    setEditMac(formatMacDisplay(outlet.connectedMac));
    setEditError(null);
  }

  async function saveMetadata(e: React.FormEvent) {
    e.preventDefault();
    if (!editingOutlet) return;
    setSavingEdit(true);
    setEditError(null);

    try {
      const res = await fetch(`/api/outlets/${editingOutlet.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: editLabel,
          connectedDeviceName: editDevice,
          connectedMac: editMac || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to update outlet");
      }

      setOutlets((prev) =>
        prev.map((o) =>
          o.id === editingOutlet.id
            ? { ...data.outlet, effectiveRole: o.effectiveRole }
            : o
        )
      );
      toast.success(`Updated metadata for outlet #${editingOutlet.outletNumber}`);
      setEditingOutlet(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSavingEdit(false);
    }
  }

  async function runOutletPower(
    outlet: OutletWithRole,
    action: "ON" | "OFF" | "REBOOT"
  ) {
    setBusyOutletId(outlet.id);
    try {
      const res = await fetch(`/api/outlets/${outlet.id}/power`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Power action failed");
      }

      setOutlets((prev) =>
        prev.map((o) =>
          o.id === outlet.id ? { ...data.outlet, effectiveRole: o.effectiveRole } : o
        )
      );
      toast.success(
        `Outlet #${outlet.outletNumber}: ${action} succeeded`,
        `${data.result.mode} mode · OID ${data.result.oid}`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Power action failed");
    } finally {
      setBusyOutletId(null);
    }
  }

  async function runPoll() {
    setPolling(true);
    try {
      const res = await fetch(`/api/pdu/${pdu.id}/poll`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to poll PDU");
      }
      if (Array.isArray(data.outlets)) {
        setOutlets(data.outlets);
      }
      toast.success(
        `Synced ${data.outlets?.length ?? outlets.length} outlets in ${data.latencyMs ?? 0}ms`,
        `${data.mode} mode${data.probe?.model ? ` · ${data.probe.model}` : ""}`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "SNMP poll failed");
    } finally {
      setPolling(false);
    }
  }

  async function runPduReboot() {
    setPduRebooting(true);
    try {
      const res = await fetch(`/api/pdu/${pdu.id}/reboot`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "PDU reboot failed");
      }
      setPduRebootOpen(false);
      toast.success(
        "Full PDU_REBOOT command dispatched",
        `${data.result.mode} mode · OID ${data.result.oid}`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "PDU reboot failed");
      setPduRebootOpen(false);
    } finally {
      setPduRebooting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to PDUs
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-zinc-950 dark:text-white">
            {pdu.name}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
            <span className="font-mono text-zinc-800 dark:text-zinc-300">
              {pdu.fqdn ?? pdu.ip}
            </span>
            {pdu.ip && pdu.fqdn && <span className="font-mono">{pdu.ip}</span>}
            <span>{pdu.location || "No location"}</span>
            <span className="uppercase">Profile: {pdu.vendorOidProfile}</span>
            <span>
              Your PDU role:{" "}
              <strong className="text-blue-600 dark:text-blue-400">
                {effectivePduRole}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={polling}
            onClick={runPoll}
            className="rubber-press inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 shadow-2xs transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${polling ? "animate-spin" : ""}`} />
            {polling ? "Syncing..." : "Sync Status"}
          </button>
          {canRebootPdu && (
            <button
              type="button"
              onClick={() => setPduRebootOpen(true)}
              className="rubber-press inline-flex items-center gap-2 rounded-lg border border-rose-500/35 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
            >
              <AlertTriangle className="h-4 w-4" />
              Reboot Entire PDU
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter outlets by #, label, device, or MAC..."
            className="w-full rounded-lg border border-zinc-200 bg-white py-2 pl-9 pr-3 text-sm text-zinc-900 placeholder-zinc-400 shadow-2xs focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500"
          />
        </div>
        <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
          Showing {filteredOutlets.length} of {outlets.length} accessible outlets
        </span>
      </div>

      {/* Mobile card list */}
      <div className="flex flex-col gap-2.5 md:hidden">
        {filteredOutlets.map((outlet) => {
          const canControl =
            outlet.effectiveRole === "outlet_power" ||
            outlet.effectiveRole === "pdu_power";
          const isBusy = busyOutletId === outlet.id;

          return (
            <div
              key={outlet.id}
              className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/60"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      #{outlet.outletNumber}
                    </span>
                    <span className="truncate text-sm font-semibold text-zinc-950 dark:text-white">
                      {outlet.label || `Outlet ${outlet.outletNumber}`}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs text-zinc-600 dark:text-zinc-400">
                    {outlet.connectedDeviceName || "Unassigned device"}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    outlet.status === "ON"
                      ? "border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : outlet.status === "OFF"
                        ? "border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                        : "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                  }`}
                >
                  {outlet.status}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
                <CopyMacButton mac={outlet.connectedMac} className="-ml-1.5" />
                {canControl ? (
                  <OutletControlPopover
                    outlet={outlet}
                    busy={isBusy}
                    onPowerAction={(action) => runOutletPower(outlet, action)}
                    onEditMetadata={() => openEditModal(outlet)}
                  />
                ) : (
                  <span className="text-xs text-zinc-500">Read-only</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xs md:block dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
            <thead className="bg-zinc-50 text-left text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:bg-zinc-950/70 dark:text-zinc-400">
              <tr>
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">Label</th>
                <th className="px-4 py-3">Connected Device</th>
                <th className="px-4 py-3">Connected MAC</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Power &amp; Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
              {filteredOutlets.map((outlet) => {
                const canControl =
                  outlet.effectiveRole === "outlet_power" ||
                  outlet.effectiveRole === "pdu_power";
                const isBusy = busyOutletId === outlet.id;

                return (
                  <tr
                    key={outlet.id}
                    className="table-row-cv transition hover:bg-zinc-50 dark:hover:bg-zinc-900/80"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
                      {outlet.outletNumber}
                    </td>
                    <td className="px-4 py-3 font-medium text-zinc-950 dark:text-white">
                      {outlet.label || <span className="text-zinc-400 dark:text-zinc-500">—</span>}
                    </td>
                    <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                      {outlet.connectedDeviceName || (
                        <span className="text-zinc-400 dark:text-zinc-500">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <CopyMacButton mac={outlet.connectedMac} className="-ml-1.5" />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                          outlet.status === "ON"
                            ? "border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : outlet.status === "OFF"
                              ? "border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                              : "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                        }`}
                      >
                        {outlet.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {canControl ? (
                        <OutletControlPopover
                          outlet={outlet}
                          busy={isBusy}
                          onPowerAction={(action) =>
                            runOutletPower(outlet, action)
                          }
                          onEditMetadata={() => openEditModal(outlet)}
                        />
                      ) : (
                        <span className="text-xs text-zinc-500">Read-only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(editingOutlet)}
        onClose={() => setEditingOutlet(null)}
        maxWidthClass="max-w-md"
      >
        {editingOutlet && (
          <>
            <ModalHeader
              title={`Edit Outlet #${editingOutlet.outletNumber}`}
              description={pdu.name}
              onClose={() => setEditingOutlet(null)}
            />
            <form onSubmit={saveMetadata} className="flex flex-col gap-4 p-6">
              <FormAlert message={editError} />
              <FormField id="pdu-edit-label" label="Outlet Label">
                <TextInput
                  id="pdu-edit-label"
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                />
              </FormField>
              <FormField id="pdu-edit-device" label="Connected Device Name">
                <TextInput
                  id="pdu-edit-device"
                  value={editDevice}
                  onChange={(e) => setEditDevice(e.target.value)}
                />
              </FormField>
              <FormField
                id="pdu-edit-mac"
                label="Connected MAC Address"
                labelAction={
                  <button
                    type="button"
                    onClick={() => setEditMac(DEFAULT_OUTLET_MAC_DISPLAY)}
                    className="text-[11px] font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                  >
                    Reset to default
                  </button>
                }
              >
                <TextInput
                  id="pdu-edit-mac"
                  mono
                  invalid={Boolean(editError)}
                  placeholder={DEFAULT_OUTLET_MAC_DISPLAY}
                  value={editMac}
                  onChange={(e) => setEditMac(formatMacInput(e.target.value))}
                />
              </FormField>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setEditingOutlet(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={savingEdit}>
                  <Check className="h-3.5 w-3.5" />
                  {savingEdit ? "Saving..." : "Save"}
                </Button>
              </div>
            </form>
          </>
        )}
      </Modal>

      <Modal
        open={pduRebootOpen}
        onClose={() => !pduRebooting && setPduRebootOpen(false)}
        maxWidthClass="max-w-md"
      >
        <div className="flex flex-col gap-4 p-6">
          <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
            <AlertTriangle className="h-6 w-6 shrink-0" />
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
              Confirm Full PDU Reboot
            </h3>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            You are about to issue{" "}
            <code className="font-mono text-rose-600 dark:text-rose-300">
              PDU_REBOOT
            </code>{" "}
            for <strong>{pdu.name}</strong> ({pdu.fqdn ?? pdu.ip}). This will
            power-cycle the PDU / all {pdu.outletCount} outlets.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              disabled={pduRebooting}
              onClick={() => setPduRebootOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={pduRebooting}
              onClick={runPduReboot}
            >
              {pduRebooting ? "Rebooting..." : "Confirm PDU Reboot"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
