"use client";

import Link from "next/link";
import { startTransition, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Edit3,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import type { AccessRole, OutletWithRole, PublicPdu } from "@/lib/authz";
import {
  DEFAULT_OUTLET_MAC_DISPLAY,
  formatMacDisplay,
  formatMacInput,
} from "@/lib/mac";
import { BulkActionToolbar } from "./dashboard/BulkActionToolbar";
import { BulkPowerConfirmationModal } from "./dashboard/BulkPowerConfirmationModal";
import {
  MAX_BULK_SELECTION,
  syncBulkSelectionMap,
  type BulkExecutionSummary,
  type BulkSelectedOutletMeta,
} from "./dashboard/types";
import { OutletControlPopover } from "./OutletControlPopover";
import { EmptyState } from "./ui/EmptyState";
import { FormAlert } from "./ui/FormAlert";
import { FormField, TextInput } from "./ui/FormFields";
import { CopyMacButton, PowerActionGroup } from "./ui/MotionPrimitives";
import { PaginationBar } from "./ui/PaginationBar";
import { ResponsiveInspector } from "./ui/ResponsiveInspector";
import { useToast } from "./ui/ToastProvider";
import { Badge, Button, Modal, ModalBody, ModalFooter, ModalHeader } from "./ui/primitives";
import {
  findOutletPageIndex,
  getOutletStatusMeta,
  isNestedInteractiveEvent,
} from "@/lib/ui-helpers";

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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [busyOutletId, setBusyOutletId] = useState<string | null>(null);
  const [pduRebootOpen, setPduRebootOpen] = useState(false);
  const [pduRebooting, setPduRebooting] = useState(false);
  const [polling, setPolling] = useState(false);
  const [selectedBulkMap, setSelectedBulkMap] = useState<
    Map<string, BulkSelectedOutletMeta>
  >(new Map());
  const [bulkAction, setBulkAction] = useState<"ON" | "OFF" | "REBOOT" | null>(null);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkSummary, setBulkSummary] = useState<BulkExecutionSummary | null>(null);
  const toast = useToast();

  const [editingOutlet, setEditingOutlet] = useState<OutletWithRole | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editDevice, setEditDevice] = useState("");
  const [editMac, setEditMac] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Uniform docked outlet inspector
  const [selectedOutletId, setSelectedOutletId] = useState<string | null>(null);
  const [displayView, setDisplayView] = useState<"all" | "list" | "map">("all");
  const [mapFilterNotice, setMapFilterNotice] = useState<string | null>(null);
  const [inspectorEditOpen, setInspectorEditOpen] = useState(false);
  const [inspLabel, setInspLabel] = useState("");
  const [inspDevice, setInspDevice] = useState("");
  const [inspMac, setInspMac] = useState("");
  const [inspectorError, setInspectorError] = useState<string | null>(null);

  const selectedOutlet = useMemo(
    () => outlets.find((o) => o.id === selectedOutletId) ?? null,
    [outlets, selectedOutletId]
  );

  useEffect(() => {
    if (selectedOutlet && !inspectorEditOpen) {
      setInspLabel(selectedOutlet.label);
      setInspDevice(selectedOutlet.connectedDeviceName);
      setInspMac(formatMacDisplay(selectedOutlet.connectedMac));
      setInspectorError(null);
    }
  }, [
    selectedOutlet?.id,
    selectedOutlet?.label,
    selectedOutlet?.connectedDeviceName,
    selectedOutlet?.connectedMac,
    inspectorEditOpen,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setInspectorEditOpen(false);
  }, [selectedOutlet?.id]);

  // Keep bulk selection metadata synchronized with latest outlet rows
  useEffect(() => {
    setSelectedBulkMap((prev) => syncBulkSelectionMap(prev, outlets));
  }, [outlets]);

  const canRebootPdu = effectivePduRole === "pdu_power";

  const filteredOutlets = useMemo(() => {
    return outlets.filter((o) => {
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
  }, [outlets, filter]);

  useEffect(() => {
    setPage(1);
  }, [filter]);

  const totalPages = Math.max(Math.ceil(filteredOutlets.length / pageSize), 1);
  const safePage = Math.min(page, totalPages);
  const pagedOutlets = useMemo(
    () =>
      filteredOutlets.slice(
        (safePage - 1) * pageSize,
        safePage * pageSize
      ),
    [filteredOutlets, safePage, pageSize]
  );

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
      toast.success(`Updated Metadata for Outlet #${editingOutlet.outletNumber}`);
      setEditingOutlet(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleInspectorSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOutlet) return;
    setSavingEdit(true);
    setInspectorError(null);

    try {
      const res = await fetch(`/api/outlets/${selectedOutlet.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: inspLabel,
          connectedDeviceName: inspDevice,
          connectedMac: inspMac || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to update outlet");
      }

      setOutlets((prev) =>
        prev.map((o) =>
          o.id === selectedOutlet.id
            ? { ...data.outlet, effectiveRole: o.effectiveRole }
            : o
        )
      );
      toast.success(`Updated Metadata for Outlet #${selectedOutlet.outletNumber}`);
      setInspectorEditOpen(false);
    } catch (err) {
      setInspectorError(err instanceof Error ? err.message : "Update failed");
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
      const actionVerb =
        action === "ON"
          ? "Powered On"
          : action === "OFF"
            ? "Powered Off"
            : "Reboot Initiated";
      if (data.result?.warning) {
        toast.warning(
          `Outlet #${outlet.outletNumber} ${actionVerb} (With Warning)`,
          data.result.warning
        );
      } else {
        toast.success(
          `Outlet #${outlet.outletNumber} ${actionVerb}`,
          outlet.label || pdu.name
        );
      }
    } catch (err) {
      toast.error(
        "Outlet Power Command Failed",
        err instanceof Error ? err.message : "Unable to reach PDU."
      );
    } finally {
      setBusyOutletId(null);
    }
  }

  function handleMapSelectOutlet(outlet: OutletWithRole) {
    setSelectedOutletId(outlet.id);
    const targetPage = findOutletPageIndex(filteredOutlets, outlet.id, pageSize);
    if (targetPage !== null) {
      setMapFilterNotice(null);
      if (targetPage !== page) {
        startTransition(() => setPage(targetPage));
      }
    } else {
      setMapFilterNotice(
        `Outlet #${outlet.outletNumber} is currently hidden by the active filter "${filter.trim()}".`
      );
    }
  }

  function toPduBulkMeta(o: OutletWithRole): BulkSelectedOutletMeta {
    return {
      id: o.id,
      pduId: pdu.id,
      pduName: pdu.name,
      outletNumber: o.outletNumber,
      label: o.label,
      connectedDeviceName: o.connectedDeviceName,
      status: o.status,
    };
  }

  function toggleBulkOne(outlet: OutletWithRole) {
    if (bulkSubmitting) return;
    setSelectedBulkMap((prev) => {
      const next = new Map(prev);
      if (next.has(outlet.id)) {
        next.delete(outlet.id);
      } else {
        if (next.size >= MAX_BULK_SELECTION) {
          toast.warning(
            "Selection Limit Reached",
            `You can select at most ${MAX_BULK_SELECTION} outlets per bulk command.`
          );
          return prev;
        }
        next.set(outlet.id, toPduBulkMeta(outlet));
      }
      return next;
    });
  }

  async function runBulkPower() {
    if (!bulkAction || selectedBulkMap.size === 0 || bulkSubmitting) return;
    setBulkSubmitting(true);
    const activeAction = bulkAction;
    try {
      const res = await fetch("/api/outlets/bulk-power", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          outletIds: Array.from(selectedBulkMap.keys()),
          action: activeAction,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Bulk power command failed");
      }

      const resultMap = new Map<string, { ok: boolean; status?: string }>();
      for (const r of data.results ?? []) {
        resultMap.set(r.outletId, r);
      }

      setOutlets((prev) =>
        prev.map((o) => {
          const r = resultMap.get(o.id);
          if (r?.ok && r.status) {
            return { ...o, status: r.status };
          }
          return o;
        })
      );

      setSelectedBulkMap(new Map());
      setBulkAction(null);

      const cleanOk = Number(data.cleanSuccessCount ?? 0);
      const warnCount = Number(data.warningCount ?? 0);
      const failCount = Number(data.failedCount ?? 0);
      const totalOk = Number(data.succeededCount ?? cleanOk + warnCount);

      if (failCount > 0 || warnCount > 0) {
        setBulkSummary({
          action: activeAction,
          results: data.results ?? [],
          succeededCount: totalOk,
          cleanSuccessCount: cleanOk,
          warningCount: warnCount,
          failedCount: failCount,
        });
      }

      if (failCount > 0 && totalOk === 0) {
        toast.error(
          `Bulk ${activeAction} Failed`,
          `All ${failCount} selected outlets failed to respond.`
        );
      } else if (failCount > 0 || warnCount > 0) {
        toast.warning(
          `Bulk ${activeAction} Completed with Alerts`,
          `${cleanOk} clean, ${warnCount} with warnings, ${failCount} failed.`
        );
      } else {
        toast.success(
          `Bulk ${activeAction} Succeeded`,
          `Updated ${totalOk} outlet${totalOk === 1 ? "" : "s"} on ${pdu.name}.`
        );
      }
    } catch (err) {
      toast.error(
        "Bulk Power Command Failed",
        err instanceof Error ? err.message : "Unable to execute bulk action."
      );
    } finally {
      setBulkSubmitting(false);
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
      if (data.warning) {
        toast.warning(
          "Outlet Statuses Synced (With Warning)",
          data.warning
        );
      } else {
        toast.success(
          "Outlet Statuses Synced",
          `${data.outlets?.length ?? outlets.length} outlets refreshed from ${pdu.name} (${data.latencyMs ?? 0}ms)`
        );
      }
    } catch (err) {
      toast.error(
        "Unable to Sync PDU Status",
        err instanceof Error ? err.message : "SNMP poll failed."
      );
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
      if (data.result?.warning) {
        toast.warning("PDU Reboot Initiated", data.result.warning);
      } else {
        toast.success(
          "PDU Reboot Initiated",
          `Reboot command sent to ${pdu.name}. Outlets will cycle shortly.`
        );
      }
    } catch (err) {
      toast.error(
        "PDU Reboot Failed",
        err instanceof Error ? err.message : "Unable to reboot PDU."
      );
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
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to power control
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white">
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
              Your PDU Role:{" "}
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

      {/* Interactive Outlet Map */}
      {outlets.length > 0 && (
        <section
          aria-label="Outlet map"
          className="rounded-xl border border-zinc-200 bg-white p-4 shadow-2xs dark:border-zinc-800/90 dark:bg-zinc-900/90"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Outlet map
              </h2>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                Select an outlet to inspect its status and controls.
              </span>
              <span className="text-xs font-medium tabular-nums text-zinc-600 dark:text-zinc-300">
                ({outlets.length} accessible)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-3 text-[11px] text-zinc-600 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                  <span>On ({outlets.filter((o) => o.status === "ON").length})</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-zinc-400 dark:bg-zinc-500" aria-hidden="true" />
                  <span>Off ({outlets.filter((o) => o.status === "OFF").length})</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                  <span>Unknown ({outlets.filter((o) => o.status !== "ON" && o.status !== "OFF").length})</span>
                </span>
              </div>

              <div
                role="group"
                aria-label="Outlet display mode"
                className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-950"
              >
                {(
                  [
                    { key: "all", label: "All" },
                    { key: "list", label: "List" },
                    { key: "map", label: "Map" },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.key}
                    type="button"
                    aria-pressed={displayView === mode.key}
                    onClick={() => setDisplayView(mode.key)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      displayView === mode.key
                        ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-white"
                        : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200"
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {displayView !== "list" && (
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8 md:grid-cols-12 lg:grid-cols-16">
              {outlets.map((o) => {
                const isSelected = selectedOutletId === o.id;
                const statusMeta = getOutletStatusMeta(o.status);
                const labelText = o.label || `Outlet ${o.outletNumber}`;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => handleMapSelectOutlet(o)}
                    title={`#${String(o.outletNumber).padStart(2, "0")} ${labelText} · ${o.connectedDeviceName || "Unassigned"} (${statusMeta.label})`}
                    aria-label={`Outlet ${o.outletNumber}, ${labelText}, ${statusMeta.srLabel}`}
                    aria-pressed={isSelected}
                    className={`flex items-center justify-between gap-1 rounded-lg border px-2 py-1.5 font-mono text-[11px] font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      isSelected
                        ? "border-blue-600 bg-blue-50 text-blue-950 ring-1 ring-blue-600 dark:border-blue-500 dark:bg-blue-500/15 dark:text-white dark:ring-blue-500"
                        : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950/70 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-900"
                    }`}
                  >
                    <span>{String(o.outletNumber).padStart(2, "0")}</span>
                    <span className="inline-flex items-center gap-1" aria-hidden="true">
                      <span className="text-[9px] leading-none opacity-75">
                        {statusMeta.glyph}
                      </span>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${statusMeta.dotClass}`}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {mapFilterNotice && (
            <div
              role="status"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200"
            >
              <span>{mapFilterNotice}</span>
              <button
                type="button"
                onClick={() => {
                  setFilter("");
                  setMapFilterNotice(null);
                }}
                className="font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-300"
              >
                Clear filter
              </button>
            </div>
          )}
        </section>
      )}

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

      {/* Master-Detail Split: Outlets + Docked Inspector */}
      <div
        className={`grid gap-5 ${
          selectedOutlet
            ? "xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_440px]"
            : "grid-cols-1"
        }`}
      >
        <div className="flex min-w-0 flex-col gap-3">
          <BulkActionToolbar
            selectedCount={selectedBulkMap.size}
            disabled={bulkSubmitting}
            onClear={() => setSelectedBulkMap(new Map())}
            onAction={(action) => setBulkAction(action)}
          />

          {/* Mobile card list */}
          {displayView !== "map" && (
          <div className="flex flex-col gap-2.5 md:hidden">
            {pagedOutlets.length === 0 ? (
              <div className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60">
                <EmptyState
                  title="No Outlets Match Your Filter"
                  description="Try clearing your search query or checking a different outlet number or MAC address."
                  action={
                    filter.trim() ? (
                      <Button size="sm" variant="outline" onClick={() => setFilter("")}>
                        Clear Filter
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              pagedOutlets.map((outlet) => {
              const canControl =
                outlet.effectiveRole === "outlet_power" ||
                outlet.effectiveRole === "pdu_power";
              const isBusy = busyOutletId === outlet.id;
              const isSelected = selectedOutletId === outlet.id;
              const statusMeta = getOutletStatusMeta(outlet.status);

              return (
                <div
                  key={outlet.id}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    setSelectedOutletId((prev) =>
                      prev === outlet.id ? null : outlet.id
                    )
                  }
                  onKeyDown={(e) => {
                    if (isNestedInteractiveEvent(e.target, e.currentTarget)) return;
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedOutletId((prev) =>
                        prev === outlet.id ? null : outlet.id
                      );
                    }
                  }}
                  className={`flex cursor-pointer flex-col gap-3 rounded-xl border p-4 shadow-2xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    isSelected
                      ? "border-blue-500/70 bg-blue-50/70 dark:border-blue-400/70 dark:bg-blue-500/8"
                      : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      {canControl && (
                        <input
                          type="checkbox"
                          aria-label={`Select outlet #${outlet.outletNumber}`}
                          checked={selectedBulkMap.has(outlet.id)}
                          onChange={() => toggleBulkOne(outlet)}
                          onClick={(e) => e.stopPropagation()}
                          className="mt-1 h-4 w-4 shrink-0 rounded border-zinc-300 text-blue-600 focus:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-950"
                        />
                      )}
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
                        {outlet.connectedDeviceName || "Unassigned Device"}
                      </p>
                      </div>
                    </div>
                    <Badge variant={statusMeta.variant} className="shrink-0">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                        aria-hidden="true"
                      />
                      {statusMeta.label}
                    </Badge>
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
                    ) : null}
                  </div>
                </div>
              );
            }))}
          </div>
          )}

          {/* Desktop table */}
          {displayView !== "map" && (() => {
            const hasAnyControllableOnPage = pagedOutlets.some(
              (o) =>
                o.effectiveRole === "outlet_power" ||
                o.effectiveRole === "pdu_power"
            );
            return (
          <div className="hidden overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xs md:block dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
                <thead className="sticky top-0 z-10 bg-zinc-50/95 text-left text-xs font-medium text-zinc-500 backdrop-blur-xs dark:bg-zinc-950/90 dark:text-zinc-400">
                  <tr>
                    {hasAnyControllableOnPage ? (
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label="Select all controllable outlets on page"
                          checked={(() => {
                            const controllable = pagedOutlets.filter(
                              (o) =>
                                o.effectiveRole === "outlet_power" ||
                                o.effectiveRole === "pdu_power"
                            );
                            return (
                              controllable.length > 0 &&
                              controllable.every((o) => selectedBulkMap.has(o.id))
                            );
                          })()}
                          onChange={(e) => {
                            if (bulkSubmitting) return;
                            const controllable = pagedOutlets.filter(
                              (o) =>
                                o.effectiveRole === "outlet_power" ||
                                o.effectiveRole === "pdu_power"
                            );
                            setSelectedBulkMap((prev) => {
                              const next = new Map(prev);
                              if (e.target.checked) {
                                let capped = false;
                                for (const o of controllable) {
                                  if (next.has(o.id)) continue;
                                  if (next.size >= MAX_BULK_SELECTION) {
                                    capped = true;
                                    break;
                                  }
                                  next.set(o.id, toPduBulkMeta(o));
                                }
                                if (capped) {
                                  toast.warning(
                                    "Selection Limit Reached",
                                    `Selected up to the maximum of ${MAX_BULK_SELECTION} outlets.`
                                  );
                                }
                              } else {
                                for (const o of controllable) next.delete(o.id);
                              }
                              return next;
                            });
                          }}
                          className="h-4 w-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-950"
                        />
                      </th>
                    ) : null}
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">Label</th>
                    <th className="px-4 py-3">Connected Device</th>
                    <th className="px-4 py-3">Connected MAC</th>
                    <th className="px-4 py-3">Status</th>
                    {hasAnyControllableOnPage ? (
                      <th className="px-4 py-3 text-right">Power &amp; Metadata</th>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                  {pagedOutlets.length === 0 ? (
                    <tr>
                      <td colSpan={5 + (hasAnyControllableOnPage ? 2 : 0)}>
                        <EmptyState
                          title="No Outlets Match Your Filter"
                          description="Try clearing your search query or checking a different outlet number or MAC address."
                          action={
                            filter.trim() ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setFilter("")}
                              >
                                Clear Filter
                              </Button>
                            ) : undefined
                          }
                        />
                      </td>
                    </tr>
                  ) : (
                    pagedOutlets.map((outlet) => {
                    const canControl =
                      outlet.effectiveRole === "outlet_power" ||
                      outlet.effectiveRole === "pdu_power";
                    const isBusy = busyOutletId === outlet.id;
                    const isSelected = selectedOutletId === outlet.id;
                    const statusMeta = getOutletStatusMeta(outlet.status);

                    return (
                      <tr
                        key={outlet.id}
                        tabIndex={0}
                        onClick={() =>
                          setSelectedOutletId((prev) =>
                            prev === outlet.id ? null : outlet.id
                          )
                        }
                        onKeyDown={(e) => {
                          if (isNestedInteractiveEvent(e.target, e.currentTarget)) return;
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedOutletId((prev) =>
                              prev === outlet.id ? null : outlet.id
                            );
                          }
                        }}
                        className={`table-row-cv cursor-pointer border-l-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                          isSelected
                            ? "border-l-blue-600 bg-blue-50/70 dark:border-l-blue-400 dark:bg-blue-500/8"
                            : "border-l-transparent hover:bg-zinc-50 dark:hover:bg-zinc-900/80"
                        }`}
                      >
                        {hasAnyControllableOnPage ? (
                          <td
                            className="px-4 py-3"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {canControl ? (
                              <input
                                type="checkbox"
                                aria-label={`Select outlet #${outlet.outletNumber}`}
                                checked={selectedBulkMap.has(outlet.id)}
                                onChange={() => toggleBulkOne(outlet)}
                                className="h-4 w-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-950"
                              />
                            ) : null}
                          </td>
                        ) : null}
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
                          <Badge variant={statusMeta.variant}>
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                              aria-hidden="true"
                            />
                            {statusMeta.label}
                          </Badge>
                        </td>
                        {hasAnyControllableOnPage ? (
                          <td
                            className="whitespace-nowrap px-4 py-3 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {canControl ? (
                              <OutletControlPopover
                                outlet={outlet}
                                busy={isBusy}
                                onPowerAction={(action) =>
                                  runOutletPower(outlet, action)
                                }
                                onEditMetadata={() => openEditModal(outlet)}
                              />
                            ) : null}
                          </td>
                        ) : null}
                      </tr>
                    );
                  }))}
                </tbody>
              </table>
            </div>
          </div>
          );
          })()}

          {displayView !== "map" && filteredOutlets.length > 0 && (
            <PaginationBar
              page={safePage}
              pageSize={pageSize}
              total={filteredOutlets.length}
              totalPages={totalPages}
              itemLabel="outlets"
              onPageChange={(next) => startTransition(() => setPage(next))}
              onPageSizeChange={(nextSize) => {
                startTransition(() => {
                  setPageSize(nextSize);
                  setPage(1);
                });
              }}
            />
          )}
        </div>

        {/* Responsive Outlet Inspector (Docked on xl+, Drawer/Sheet on <xl) */}
        <ResponsiveInspector
          open={Boolean(selectedOutlet)}
          ariaLabel={
            selectedOutlet
              ? `Outlet ${selectedOutlet.outletNumber} details`
              : "Outlet details"
          }
          onClose={() => setSelectedOutletId(null)}
        >
        {selectedOutlet && (() => {
          const inspStatusMeta = getOutletStatusMeta(selectedOutlet.status);
          return (
          <aside className="animate-rubber-in h-fit rounded-xl border-zinc-200 bg-white p-5 xl:sticky xl:top-20 xl:border xl:shadow-xl dark:border-zinc-800 dark:bg-zinc-900/90 dark:xl:shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    #{String(selectedOutlet.outletNumber).padStart(2, "0")}
                  </span>
                  <Badge variant={inspStatusMeta.variant}>
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${inspStatusMeta.dotClass}`}
                      aria-hidden="true"
                    />
                    {inspStatusMeta.label}
                  </Badge>
                </div>
                <h2 className="mt-2 truncate text-base font-semibold text-zinc-950 dark:text-white">
                  {selectedOutlet.label || `Outlet ${selectedOutlet.outletNumber}`}
                </h2>
                <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {pdu.name}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close inspector"
                onClick={() => setSelectedOutletId(null)}
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-3 text-sm">
              <div className="flex flex-col gap-0.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Connected Device
                </span>
                <span className="font-medium text-zinc-900 dark:text-zinc-100">
                  {selectedOutlet.connectedDeviceName || "Unassigned Device"}
                </span>
              </div>

              <div className="flex flex-col gap-0.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  MAC Address
                </span>
                <div className="-ml-1.5">
                  <CopyMacButton mac={selectedOutlet.connectedMac} />
                </div>
              </div>
            </div>

            {(selectedOutlet.effectiveRole === "outlet_power" ||
              selectedOutlet.effectiveRole === "pdu_power") && (
              <div className="mt-5 flex flex-col gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Power Control
                </span>
                <PowerActionGroup
                  disabled={busyOutletId === selectedOutlet.id}
                  onAction={(action) => runOutletPower(selectedOutlet, action)}
                />

                <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setInspectorEditOpen((v) => !v)}
                    className="rubber-press flex w-full items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-800 hover:border-zinc-300 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:text-white"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Edit3 className="h-3.5 w-3.5 text-zinc-400" />
                      Edit Outlet Metadata
                    </span>
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {inspectorEditOpen ? "Collapse" : "Expand"}
                    </span>
                  </button>

                  <div
                    className="expand-grid"
                    data-open={inspectorEditOpen ? "true" : "false"}
                  >
                    <div>
                      <form
                        onSubmit={handleInspectorSave}
                        className="flex flex-col gap-3 pt-3"
                      >
                        <FormAlert message={inspectorError} />
                        <FormField id="pdu-insp-label" label="Outlet Label">
                          <TextInput
                            id="pdu-insp-label"
                            value={inspLabel}
                            onChange={(e) => setInspLabel(e.target.value)}
                          />
                        </FormField>
                        <FormField id="pdu-insp-device" label="Connected Device">
                          <TextInput
                            id="pdu-insp-device"
                            value={inspDevice}
                            onChange={(e) => setInspDevice(e.target.value)}
                          />
                        </FormField>
                        <FormField
                          id="pdu-insp-mac"
                          label="MAC Address"
                          labelAction={
                            <button
                              type="button"
                              onClick={() =>
                                setInspMac(DEFAULT_OUTLET_MAC_DISPLAY)
                              }
                              className="text-[11px] font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                            >
                              Reset Default
                            </button>
                          }
                        >
                          <TextInput
                            id="pdu-insp-mac"
                            mono
                            invalid={Boolean(inspectorError)}
                            placeholder={DEFAULT_OUTLET_MAC_DISPLAY}
                            value={inspMac}
                            onChange={(e) =>
                              setInspMac(formatMacInput(e.target.value))
                            }
                          />
                        </FormField>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={savingEdit}
                          className="w-full"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {savingEdit ? "Saving..." : "Save Metadata"}
                        </Button>
                      </form>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </aside>
          );
        })()}
        </ResponsiveInspector>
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
            <form onSubmit={saveMetadata} className="flex min-h-0 flex-1 flex-col">
              <ModalBody className="flex flex-col gap-4">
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
                      className="text-xs font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                    >
                      Reset to Default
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
              </ModalBody>
              <ModalFooter>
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
              </ModalFooter>
            </form>
          </>
        )}
      </Modal>

      <BulkPowerConfirmationModal
        bulkAction={bulkAction}
        selectedOutlets={Array.from(selectedBulkMap.values())}
        visibleOutletIds={new Set(pagedOutlets.map((o) => o.id))}
        submitting={bulkSubmitting}
        executionSummary={bulkSummary}
        onRemoveSelected={(id) => {
          if (bulkSubmitting) return;
          setSelectedBulkMap((prev) => {
            const next = new Map(prev);
            next.delete(id);
            if (next.size === 0) setBulkAction(null);
            return next;
          });
        }}
        onClearAll={() => {
          if (bulkSubmitting) return;
          setSelectedBulkMap(new Map());
          setBulkAction(null);
        }}
        onClose={() => {
          if (bulkSubmitting) return;
          setBulkAction(null);
          setBulkSummary(null);
        }}
        onConfirm={runBulkPower}
      />

      <Modal
        open={pduRebootOpen}
        onClose={() => !pduRebooting && setPduRebootOpen(false)}
        disableClose={pduRebooting}
        maxWidthClass="max-w-md"
      >
        <ModalHeader
          title="Confirm Full PDU Reboot"
          description={`${pdu.name} (${pdu.fqdn ?? pdu.ip})`}
          onClose={() => setPduRebootOpen(false)}
          disableClose={pduRebooting}
        />
        <ModalBody>
          <div className="flex items-start gap-3 rounded-lg border border-rose-500/25 bg-rose-50 p-3.5 text-sm text-rose-900 dark:bg-rose-500/10 dark:text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            <span>
              Issuing <code className="font-mono font-semibold">PDU_REBOOT</code> will
              power-cycle the PDU and all {pdu.outletCount} outlets.
            </span>
          </div>
        </ModalBody>
        <ModalFooter>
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
        </ModalFooter>
      </Modal>
    </div>
  );
}
