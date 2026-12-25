"use client";

import Link from "next/link";
import { startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Edit3,
  ExternalLink,
  LayoutList,
  Search,
  Server,
  SlidersHorizontal,
  X,
  Zap,
} from "lucide-react";
import type { AccessibleOutletRow, AccessiblePduSummary } from "@/lib/authz";
import {
  DEFAULT_OUTLET_MAC_DISPLAY,
  formatMacDisplay,
  formatMacInput,
} from "@/lib/mac";
import { getModelDisplayInfo } from "@/lib/pdu-models";
import { OutletControlPopover } from "./OutletControlPopover";
import { FormAlert } from "./ui/FormAlert";
import { FormField, TextInput } from "./ui/FormFields";
import {
  BlurIconCrossfade,
  CopyMacButton,
  PowerActionGroup,
} from "./ui/MotionPrimitives";
import { PaginationBar } from "./ui/PaginationBar";
import { useToast } from "./ui/ToastProvider";
import { Badge, Button, Modal, ModalHeader } from "./ui/primitives";

interface DashboardClientProps {
  initialOutlets: AccessibleOutletRow[];
  initialPdus: AccessiblePduSummary[];
  availableTags: string[];
}

type SortKey = "outlet" | "device" | "pdu" | "status";
type SortDir = "asc" | "desc";

const ROLE_BADGE: Record<string, "indigo" | "emerald" | "neutral"> = {
  pdu_power: "indigo",
  outlet_power: "emerald",
  viewer: "neutral",
};

export function DashboardClient({
  initialOutlets,
  initialPdus,
  availableTags,
}: DashboardClientProps) {
  const [view, setView] = useState<"outlets" | "pdus">("outlets");
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [searchFocused, setSearchFocused] = useState(false);

  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "ON" | "OFF" | "UNKNOWN"
  >("ALL");
  const [tagFilter, setTagFilter] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("pdu");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [outlets, setOutlets] = useState<AccessibleOutletRow[]>(initialOutlets);
  const [pdus] = useState<AccessiblePduSummary[]>(initialPdus);

  // Master-detail inspector state
  const [selectedOutletId, setSelectedOutletId] = useState<string | null>(null);
  const [inspectorEditOpen, setInspectorEditOpen] = useState(false);
  const [inspLabel, setInspLabel] = useState("");
  const [inspDevice, setInspDevice] = useState("");
  const [inspMac, setInspMac] = useState("");

  const [busyOutletId, setBusyOutletId] = useState<string | null>(null);
  const toast = useToast();

  // Fallback modal for quick edit from popover
  const [editingOutlet, setEditingOutlet] = useState<AccessibleOutletRow | null>(
    null
  );
  const [editLabel, setEditLabel] = useState("");
  const [editDevice, setEditDevice] = useState("");
  const [editMac, setEditMac] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [inspectorError, setInspectorError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOutlets(initialOutlets);
  }, [initialOutlets]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        document.activeElement?.tagName !== "SELECT"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    setPage(1);
  }, [deferredQuery, statusFilter, tagFilter, view, sortKey, sortDir]);

  const selectedOutlet = useMemo(
    () => outlets.find((o) => o.id === selectedOutletId) ?? null,
    [outlets, selectedOutletId]
  );

  useEffect(() => {
    if (selectedOutlet) {
      setInspLabel(selectedOutlet.label);
      setInspDevice(selectedOutlet.connectedDeviceName);
      setInspMac(formatMacDisplay(selectedOutlet.connectedMac));
      setInspectorError(null);
      setInspectorEditOpen(false);
    }
  }, [selectedOutlet?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const stats = useMemo(() => {
    let onCount = 0;
    let offCount = 0;
    let unknownCount = 0;
    for (const o of outlets) {
      if (o.status === "ON") onCount++;
      else if (o.status === "OFF") offCount++;
      else unknownCount++;
    }
    let onlinePdus = 0;
    for (const p of pdus) {
      if (p.isOnline) onlinePdus++;
    }
    return {
      totalOutlets: outlets.length,
      onCount,
      offCount,
      unknownCount,
      totalPdus: pdus.length,
      onlinePdus,
    };
  }, [outlets, pdus]);

  const filteredOutlets = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const qHex = q.replace(/[:.\-\s]/g, "");
    const checkHex = qHex.length >= 2 && /^[0-9a-f]+$/.test(qHex);

    const matched = outlets.filter((o) => {
      if (statusFilter !== "ALL" && o.status !== statusFilter) return false;
      if (tagFilter && !(o.pduTags ?? []).includes(tagFilter)) return false;
      if (!q) return true;

      if (
        o.label.toLowerCase().includes(q) ||
        o.connectedDeviceName.toLowerCase().includes(q) ||
        o.pduName.toLowerCase().includes(q) ||
        (o.pduFqdn ?? "").toLowerCase().includes(q) ||
        (o.pduIp ?? "").toLowerCase().includes(q) ||
        o.pduLocation.toLowerCase().includes(q) ||
        (o.pduModel ?? "").toLowerCase().includes(q) ||
        (o.pduTags ?? []).some((t) => t.toLowerCase().includes(q))
      ) {
        return true;
      }

      if (checkHex) {
        const macHex = (o.connectedMac ?? "").replace(/[:.\-\s]/g, "").toLowerCase();
        if (macHex.includes(qHex)) return true;
      }

      return false;
    });

    const dir = sortDir === "asc" ? 1 : -1;
    return [...matched].sort((a, b) => {
      if (sortKey === "outlet") {
        const cmp = (a.label || "").localeCompare(b.label || "");
        return cmp !== 0 ? cmp * dir : (a.outletNumber - b.outletNumber) * dir;
      }
      if (sortKey === "device") {
        return (
          (a.connectedDeviceName || "").localeCompare(b.connectedDeviceName || "") *
          dir
        );
      }
      if (sortKey === "status") {
        return a.status.localeCompare(b.status) * dir;
      }
      const pduCmp = a.pduName.localeCompare(b.pduName);
      return pduCmp !== 0
        ? pduCmp * dir
        : (a.outletNumber - b.outletNumber) * dir;
    });
  }, [outlets, deferredQuery, statusFilter, tagFilter, sortKey, sortDir]);

  const pduIdsMatchingOutletQuery = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return null;
    const set = new Set<string>();
    for (const o of filteredOutlets) {
      set.add(o.pduId);
    }
    return set;
  }, [deferredQuery, filteredOutlets]);

  const filteredPdus = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const qHex = q.replace(/[:.\-\s]/g, "");
    const checkHex = qHex.length >= 2 && /^[0-9a-f]+$/.test(qHex);

    return pdus.filter((p) => {
      if (tagFilter && !(p.tags ?? []).includes(tagFilter)) return false;
      if (!q) return true;

      if (
        p.name.toLowerCase().includes(q) ||
        (p.fqdn ?? "").toLowerCase().includes(q) ||
        (p.ip ?? "").toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        (p.model ?? "").toLowerCase().includes(q) ||
        (p.tags ?? []).some((t) => t.toLowerCase().includes(q))
      ) {
        return true;
      }

      if (checkHex) {
        const pduMacHex = (p.macAddress ?? "").replace(/[:.\-\s]/g, "").toLowerCase();
        if (pduMacHex.includes(qHex)) return true;
      }

      return pduIdsMatchingOutletQuery?.has(p.id) ?? false;
    });
  }, [pdus, deferredQuery, tagFilter, pduIdsMatchingOutletQuery]);

  const activeTotal =
    view === "outlets" ? filteredOutlets.length : filteredPdus.length;
  const totalPages = Math.max(Math.ceil(activeTotal / pageSize), 1);
  const safePage = Math.min(page, totalPages);

  const pagedOutlets = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredOutlets.slice(start, start + pageSize);
  }, [filteredOutlets, safePage, pageSize]);

  const pagedPdus = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredPdus.slice(start, start + pageSize);
  }, [filteredPdus, safePage, pageSize]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  async function runOutletPower(
    outlet: AccessibleOutletRow,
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
          o.id === outlet.id
            ? {
                ...o,
                status: data.outlet.status,
                statusUpdatedAt: data.outlet.statusUpdatedAt,
              }
            : o
        )
      );
      toast.success(
        `${outlet.label || `Outlet #${outlet.outletNumber}`}: ${action} succeeded`,
        `${outlet.pduName} (${data.result.mode} mode)`
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Power action failed",
        outlet.pduName
      );
    } finally {
      setBusyOutletId(null);
    }
  }

  function openEditModal(outlet: AccessibleOutletRow) {
    setEditingOutlet(outlet);
    setEditLabel(outlet.label);
    setEditDevice(outlet.connectedDeviceName);
    setEditMac(formatMacDisplay(outlet.connectedMac));
    setModalError(null);
  }

  async function saveOutletPatch(
    outletId: string,
    outletNumber: number,
    payload: { label: string; connectedDeviceName: string; connectedMac: string | null },
    onError: (msg: string) => void
  ): Promise<boolean> {
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/outlets/${outletId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to update outlet");
      }
      setOutlets((prev) =>
        prev.map((o) =>
          o.id === outletId
            ? {
                ...o,
                label: data.outlet.label,
                connectedDeviceName: data.outlet.connectedDeviceName,
                connectedMac: data.outlet.connectedMac,
              }
            : o
        )
      );
      toast.success(
        `Updated ${data.outlet.label || `Outlet #${outletNumber}`}`
      );
      return true;
    } catch (err) {
      onError(err instanceof Error ? err.message : "Update failed");
      return false;
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleModalSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editingOutlet) return;
    setModalError(null);
    const ok = await saveOutletPatch(
      editingOutlet.id,
      editingOutlet.outletNumber,
      {
        label: editLabel,
        connectedDeviceName: editDevice,
        connectedMac: editMac || null,
      },
      setModalError
    );
    if (ok) setEditingOutlet(null);
  }

  async function handleInspectorSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOutlet) return;
    setInspectorError(null);
    const ok = await saveOutletPatch(
      selectedOutlet.id,
      selectedOutlet.outletNumber,
      {
        label: inspLabel,
        connectedDeviceName: inspDevice,
        connectedMac: inspMac || null,
      },
      setInspectorError
    );
    if (ok) setInspectorEditOpen(false);
  }

  const onPct =
    stats.totalOutlets > 0
      ? Math.round((stats.onCount / stats.totalOutlets) * 100)
      : 0;

  const cellPad = density === "compact" ? "px-4 py-2.5" : "px-5 py-3.5";

  const renderSortIcon = (key: SortKey) => {
    const active = sortKey === key;
    return (
      <BlurIconCrossfade activeKey={`${key}-${active ? sortDir : "none"}`}>
        {!active ? (
          <ArrowUpDown className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500" />
        ) : sortDir === "asc" ? (
          <ArrowUp className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
        ) : (
          <ArrowDown className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
        )}
      </BlurIconCrossfade>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header + Operational Telemetry Strip */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            Power Control
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Click any row to inspect &amp; edit inline, or use quick controls directly.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-2xs sm:flex sm:flex-wrap sm:items-center sm:gap-6 sm:px-5 dark:border-zinc-800/80 dark:bg-[#111114]">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Outlets
            </span>
            <span className="text-lg font-semibold tabular-nums text-zinc-950 dark:text-white">
              {stats.totalOutlets.toLocaleString()}
            </span>
          </div>

          <div className="hidden h-8 w-px bg-zinc-200 sm:block dark:bg-zinc-800" />

          <div className="flex min-w-32 flex-col gap-1 sm:min-w-36">
            <div className="flex items-center justify-between gap-3 text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              <span>Power ON</span>
              <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                {onPct}%
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-lg font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {stats.onCount.toLocaleString()}
              </span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${onPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="hidden h-8 w-px bg-zinc-200 sm:block dark:bg-zinc-800" />

          <div className="flex flex-col">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Power OFF
            </span>
            <span className="text-lg font-semibold tabular-nums text-rose-600 dark:text-rose-400">
              {stats.offCount.toLocaleString()}
            </span>
          </div>

          <div className="hidden h-8 w-px bg-zinc-200 sm:block dark:bg-zinc-800" />

          <div className="flex flex-col">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Online PDUs
            </span>
            <span className="text-lg font-semibold tabular-nums text-zinc-950 dark:text-white">
              {stats.onlinePdus}
              <span className="text-sm font-normal text-zinc-500 dark:text-zinc-400">
                {" "}
                / {stats.totalPdus}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Command Bar with Staged Focus */}
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-3 shadow-2xs lg:flex-row lg:items-center lg:justify-between dark:border-zinc-800/80 dark:bg-[#111114]">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="Dashboard view"
            className={`inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 transition-opacity duration-200 dark:border-zinc-800 dark:bg-zinc-950 ${
              searchFocused ? "opacity-60" : "opacity-100"
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={view === "outlets"}
              onClick={() => startTransition(() => setView("outlets"))}
              className={`rubber-press inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-[13px] font-medium ${
                view === "outlets"
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" />
              Outlets
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === "pdus"}
              onClick={() => startTransition(() => setView("pdus"))}
              className={`rubber-press inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-[13px] font-medium ${
                view === "pdus"
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              <Server className="h-3.5 w-3.5" />
              PDUs
            </button>
          </div>

          <div
            className={`relative w-full transition-all duration-200 sm:w-96 ${
              searchFocused ? "sm:w-[440px]" : ""
            }`}
          >
            <Search
              className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors ${
                searchFocused
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-zinc-400"
              }`}
            />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search outlet, device, MAC, PDU, tag... ( / )"
              className={`w-full rounded-lg border bg-zinc-50 py-2 pl-9 pr-9 text-sm text-zinc-950 placeholder-zinc-400 transition focus:outline-none dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500 ${
                searchFocused
                  ? "border-blue-500/80 ring-2 ring-blue-500/25"
                  : "border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700"
              }`}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div
          className={`flex flex-wrap items-center gap-2.5 transition-opacity duration-200 ${
            searchFocused ? "opacity-60" : "opacity-100"
          }`}
        >
          {view === "outlets" && (
            <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
              {(["ALL", "ON", "OFF", "UNKNOWN"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => startTransition(() => setStatusFilter(s))}
                  className={`rubber-press rounded-md px-2.5 py-1 font-medium ${
                    statusFilter === s
                      ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-white"
                      : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  {s === "ALL" ? "All" : s}
                </button>
              ))}
            </div>
          )}

          {availableTags.length > 0 && (
            <select
              aria-label="Filter by tag"
              value={tagFilter}
              onChange={(e) =>
                startTransition(() => setTagFilter(e.target.value))
              }
              className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-[13px] text-zinc-800 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="">All Tags</option>
              {availableTags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            title="Toggle table row density"
            onClick={() =>
              setDensity((d) =>
                d === "comfortable" ? "compact" : "comfortable"
              )
            }
            className="rubber-press hidden items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:text-zinc-950 md:inline-flex dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:text-white"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400" />
            {density === "comfortable" ? "Comfortable" : "Compact"}
          </button>
        </div>
      </div>

      {/* Main Content: Ultrawide Master-Detail Split when an outlet is selected */}
      {view === "outlets" ? (
        <div
          className={`grid gap-5 ${
            selectedOutlet
              ? "xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_440px]"
              : "grid-cols-1"
          }`}
        >
          <div className="animate-mask-reveal flex min-w-0 flex-col gap-3">
            {/* Mobile Card List */}
            <div className="flex flex-col gap-2.5 md:hidden">
              {pagedOutlets.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 bg-white px-5 py-12 text-center text-sm text-zinc-500 dark:border-zinc-800/80 dark:bg-[#111114] dark:text-zinc-400">
                  No outlets match your current filters.
                </div>
              ) : (
                pagedOutlets.map((outlet) => {
                  const canControl =
                    outlet.effectiveRole === "outlet_power" ||
                    outlet.effectiveRole === "pdu_power";
                  const isBusy = busyOutletId === outlet.id;
                  const info = getModelDisplayInfo(
                    outlet.pduModel,
                    outlet.pduVendorOidProfile
                  );

                  return (
                    <div
                      key={outlet.id}
                      onClick={() => setSelectedOutletId(outlet.id)}
                      className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-2xs transition active:scale-[0.99] dark:border-zinc-800/80 dark:bg-[#111114]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                              #{String(outlet.outletNumber).padStart(2, "0")}
                            </span>
                            <span className="truncate text-sm font-semibold text-zinc-950 dark:text-white">
                              {outlet.label || `Outlet ${outlet.outletNumber}`}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-xs font-medium text-zinc-700 dark:text-zinc-300">
                            {outlet.connectedDeviceName || "Unassigned device"}
                          </p>
                          <Link
                            href={`/pdu/${outlet.pduId}`}
                            onClick={(e) => e.stopPropagation()}
                            className="mt-0.5 inline-block text-xs text-blue-600 hover:underline dark:text-blue-400"
                          >
                            {outlet.pduName} · {info.manufacturer} {info.modelLabel}
                          </Link>
                        </div>
                        <span
                          className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            outlet.status === "ON"
                              ? "border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                              : outlet.status === "OFF"
                                ? "border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                                : "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              outlet.status === "ON"
                                ? "bg-emerald-500"
                                : outlet.status === "OFF"
                                  ? "bg-rose-500"
                                  : "bg-zinc-400"
                            }`}
                          />
                          {outlet.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-zinc-200 pt-2.5 dark:border-zinc-800/80">
                        <CopyMacButton mac={outlet.connectedMac} className="-ml-1.5" />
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
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto rounded-xl border border-zinc-200 bg-white shadow-2xs md:block dark:border-zinc-800/80 dark:bg-[#111114]">
              <table className="min-w-full divide-y divide-zinc-200 text-sm dark:divide-zinc-800/80">
                <thead className="sticky top-0 z-10 bg-zinc-50/95 text-left text-xs font-semibold uppercase tracking-wider text-zinc-500 backdrop-blur-md dark:bg-zinc-950/95 dark:text-zinc-400">
                  <tr>
                    <th
                      scope="col"
                      aria-sort={
                        sortKey === "outlet"
                          ? sortDir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="px-5 py-3.5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort("outlet")}
                        className="inline-flex items-center gap-1.5 hover:text-zinc-950 dark:hover:text-white"
                      >
                        Outlet
                        {renderSortIcon("outlet")}
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        sortKey === "device"
                          ? sortDir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="px-5 py-3.5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort("device")}
                        className="inline-flex items-center gap-1.5 hover:text-zinc-950 dark:hover:text-white"
                      >
                        Connected Device &amp; MAC
                        {renderSortIcon("device")}
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        sortKey === "pdu"
                          ? sortDir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="px-5 py-3.5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort("pdu")}
                        className="inline-flex items-center gap-1.5 hover:text-zinc-950 dark:hover:text-white"
                      >
                        PDU &amp; Location
                        {renderSortIcon("pdu")}
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        sortKey === "status"
                          ? sortDir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="px-5 py-3.5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort("status")}
                        className="inline-flex items-center gap-1.5 hover:text-zinc-950 dark:hover:text-white"
                      >
                        Status
                        {renderSortIcon("status")}
                      </button>
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/60">
                  {pagedOutlets.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-5 py-14 text-center text-sm text-zinc-500 dark:text-zinc-400"
                      >
                        No outlets match your current filters.
                      </td>
                    </tr>
                  ) : (
                    pagedOutlets.map((outlet) => {
                      const canControl =
                        outlet.effectiveRole === "outlet_power" ||
                        outlet.effectiveRole === "pdu_power";
                      const isBusy = busyOutletId === outlet.id;
                      const isSelected = selectedOutletId === outlet.id;
                      const info = getModelDisplayInfo(
                        outlet.pduModel,
                        outlet.pduVendorOidProfile
                      );

                      return (
                        <tr
                          key={outlet.id}
                          onClick={() =>
                            setSelectedOutletId((prev) =>
                              prev === outlet.id ? null : outlet.id
                            )
                          }
                          className={`table-row-cv cursor-pointer border-l-2 transition-colors ${
                            isSelected
                              ? "border-l-blue-600 bg-blue-50/70 dark:border-l-blue-400 dark:bg-blue-500/[0.08]"
                              : "border-l-transparent hover:bg-zinc-50 dark:hover:bg-white/[0.03]"
                          }`}
                        >
                          <td className={cellPad}>
                            <div className="flex items-center gap-2.5">
                              <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                                #{String(outlet.outletNumber).padStart(2, "0")}
                              </span>
                              <span className="text-sm font-medium text-zinc-950 dark:text-white">
                                {outlet.label || `Outlet ${outlet.outletNumber}`}
                              </span>
                            </div>
                          </td>
                          <td className={cellPad}>
                            <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                              {outlet.connectedDeviceName || (
                                <span className="text-zinc-400 dark:text-zinc-500">
                                  Unassigned device
                                </span>
                              )}
                            </div>
                            <div className="-ml-1.5 mt-0.5">
                              <CopyMacButton mac={outlet.connectedMac} />
                            </div>
                          </td>
                          <td className={cellPad}>
                            <Link
                              href={`/pdu/${outlet.pduId}`}
                              onClick={(e) => e.stopPropagation()}
                              className="group inline-flex flex-col"
                            >
                              <span className="text-sm font-medium text-blue-600 group-hover:text-blue-500 group-hover:underline dark:text-blue-400 dark:group-hover:text-blue-300">
                                {outlet.pduName}
                              </span>
                              <span className="text-[13px] text-zinc-500 dark:text-zinc-400">
                                {info.manufacturer} {info.modelLabel}
                                {outlet.pduLocation
                                  ? ` · ${outlet.pduLocation}`
                                  : ""}
                              </span>
                            </Link>
                          </td>
                          <td className={`whitespace-nowrap ${cellPad}`}>
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                                outlet.status === "ON"
                                  ? "border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                                  : outlet.status === "OFF"
                                    ? "border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                                    : "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  outlet.status === "ON"
                                    ? "bg-emerald-500"
                                    : outlet.status === "OFF"
                                      ? "bg-rose-500"
                                      : "bg-zinc-400"
                                }`}
                              />
                              {outlet.status}
                            </span>
                          </td>
                          <td
                            className={`whitespace-nowrap text-right ${cellPad}`}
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
                            ) : (
                              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                                Read-only
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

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
          </div>

          {/* Docked Right Inspector Panel (Ultrawide Split View / Mobile Drawer) */}
          {selectedOutlet && (
            <aside className="animate-rubber-in h-fit rounded-xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-800 dark:bg-[#141418] dark:shadow-2xl xl:sticky xl:top-20">
              <div className="flex items-start justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                      #{String(selectedOutlet.outletNumber).padStart(2, "0")}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                        selectedOutlet.status === "ON"
                          ? "border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                          : selectedOutlet.status === "OFF"
                            ? "border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                            : "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                      }`}
                    >
                      {selectedOutlet.status}
                    </span>
                  </div>
                  <h2 className="mt-2 truncate text-base font-semibold text-zinc-950 dark:text-white">
                    {selectedOutlet.label ||
                      `Outlet ${selectedOutlet.outletNumber}`}
                  </h2>
                  <Link
                    href={`/pdu/${selectedOutlet.pduId}`}
                    className="mt-0.5 inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-500 hover:underline dark:text-blue-400 dark:hover:text-blue-300"
                  >
                    {selectedOutlet.pduName}
                    <ExternalLink className="h-3 w-3" />
                  </Link>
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
                    {selectedOutlet.connectedDeviceName || "Unassigned device"}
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

                {selectedOutlet.pduLocation && (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Location
                    </span>
                    <span className="text-zinc-700 dark:text-zinc-300">
                      {selectedOutlet.pduLocation}
                    </span>
                  </div>
                )}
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

                  {/* Expanding the Same Element: inline metadata editor */}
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
                          <FormField id="insp-outlet-label" label="Outlet Label">
                            <TextInput
                              id="insp-outlet-label"
                              value={inspLabel}
                              onChange={(e) => setInspLabel(e.target.value)}
                            />
                          </FormField>
                          <FormField id="insp-device-name" label="Connected Device">
                            <TextInput
                              id="insp-device-name"
                              value={inspDevice}
                              onChange={(e) => setInspDevice(e.target.value)}
                            />
                          </FormField>
                          <FormField
                            id="insp-mac-address"
                            label="MAC Address"
                            labelAction={
                              <button
                                type="button"
                                onClick={() =>
                                  setInspMac(DEFAULT_OUTLET_MAC_DISPLAY)
                                }
                                className="text-[11px] font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                              >
                                Reset default
                              </button>
                            }
                          >
                            <TextInput
                              id="insp-mac-address"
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
          )}
        </div>
      ) : (
        /* PDUs View */
        <div className="animate-mask-reveal flex flex-col gap-3">
          {/* Mobile PDU Cards */}
          <div className="flex flex-col gap-2.5 md:hidden">
            {pagedPdus.length === 0 ? (
              <div className="rounded-xl border border-zinc-200 bg-white px-5 py-12 text-center text-sm text-zinc-500 dark:border-zinc-800/80 dark:bg-[#111114] dark:text-zinc-400">
                No PDUs match your current filters.
              </div>
            ) : (
              pagedPdus.map((pdu) => {
                const info = getModelDisplayInfo(pdu.model, pdu.vendorOidProfile);
                return (
                  <Link
                    key={pdu.id}
                    href={`/pdu/${pdu.id}`}
                    className="flex flex-col gap-2.5 rounded-xl border border-zinc-200 bg-white p-4 shadow-2xs transition hover:border-zinc-300 dark:border-zinc-800/80 dark:bg-[#111114] dark:hover:border-zinc-700"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            pdu.isOnline ? "bg-emerald-500" : "bg-rose-500"
                          }`}
                        />
                        <span className="truncate font-semibold text-zinc-950 dark:text-white">
                          {pdu.name}
                        </span>
                      </div>
                      <Badge variant={ROLE_BADGE[pdu.effectiveRole] ?? "neutral"}>
                        <Zap className="h-3 w-3" />
                        {pdu.effectiveRole}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono text-zinc-700 dark:text-zinc-300">
                        {pdu.fqdn ?? pdu.ip}
                      </span>
                      <span className="font-mono tabular-nums">
                        {pdu.matchedOutletsCount}/{pdu.outletCount} outlets
                      </span>
                    </div>
                    <div className="text-xs text-zinc-600 dark:text-zinc-400">
                      {info.manufacturer} · {info.modelLabel}
                    </div>
                  </Link>
                );
              })
            )}
          </div>

          {/* Desktop PDU Table */}
          <div className="hidden overflow-x-auto rounded-xl border border-zinc-200 bg-white shadow-2xs md:block dark:border-zinc-800/80 dark:bg-[#111114]">
            <table className="min-w-full divide-y divide-zinc-200 text-sm dark:divide-zinc-800/80">
              <thead className="sticky top-0 z-10 bg-zinc-50/95 text-left text-xs font-semibold uppercase tracking-wider text-zinc-500 backdrop-blur-md dark:bg-zinc-950/95 dark:text-zinc-400">
                <tr>
                  <th className="px-5 py-3.5">PDU</th>
                  <th className="px-5 py-3.5">Hostname</th>
                  <th className="px-5 py-3.5">Manufacturer &amp; Type</th>
                  <th className="px-5 py-3.5">Tags</th>
                  <th className="px-5 py-3.5">Outlets</th>
                  <th className="px-5 py-3.5 text-right">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/60">
                {pagedPdus.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-14 text-center text-sm text-zinc-500 dark:text-zinc-400"
                    >
                      No PDUs match your current filters.
                    </td>
                  </tr>
                ) : (
                  pagedPdus.map((pdu) => {
                    const info = getModelDisplayInfo(
                      pdu.model,
                      pdu.vendorOidProfile
                    );
                    return (
                      <tr
                        key={pdu.id}
                        className="table-row-cv transition hover:bg-zinc-50 dark:hover:bg-white/[0.03]"
                      >
                        <td className={cellPad}>
                          <Link
                            href={`/pdu/${pdu.id}`}
                            className="group flex items-center gap-2.5"
                          >
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                pdu.isOnline ? "bg-emerald-500" : "bg-rose-500"
                              }`}
                            />
                            <div className="flex flex-col">
                              <span className="font-medium text-zinc-950 group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400">
                                {pdu.name}
                              </span>
                              {pdu.location && (
                                <span className="text-[13px] text-zinc-500 dark:text-zinc-400">
                                  {pdu.location}
                                </span>
                              )}
                            </div>
                          </Link>
                        </td>
                        <td
                          className={`font-mono text-[13px] text-zinc-700 dark:text-zinc-300 ${cellPad}`}
                        >
                          {pdu.fqdn ?? pdu.ip}
                        </td>
                        <td className={cellPad}>
                          <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                            {info.manufacturer} &middot; {info.modelLabel}
                          </div>
                          <div className="text-[13px] text-zinc-500 dark:text-zinc-400">
                            {info.typeLabel}
                          </div>
                        </td>
                        <td className={cellPad}>
                          {pdu.tags && pdu.tags.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {pdu.tags.map((t) => (
                                <Badge key={t} variant="indigo">
                                  {t}
                                </Badge>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-zinc-400 dark:text-zinc-500">—</span>
                          )}
                        </td>
                        <td
                          className={`whitespace-nowrap font-mono text-[13px] tabular-nums text-zinc-700 dark:text-zinc-300 ${cellPad}`}
                        >
                          {pdu.matchedOutletsCount}/{pdu.outletCount}
                        </td>
                        <td
                          className={`whitespace-nowrap text-right ${cellPad}`}
                        >
                          <Link href={`/pdu/${pdu.id}`}>
                            <Badge
                              variant={ROLE_BADGE[pdu.effectiveRole] ?? "neutral"}
                            >
                              <Zap className="h-3 w-3" />
                              {pdu.effectiveRole}
                            </Badge>
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <PaginationBar
            page={safePage}
            pageSize={pageSize}
            total={filteredPdus.length}
            totalPages={totalPages}
            itemLabel="PDUs"
            onPageChange={(next) => startTransition(() => setPage(next))}
            onPageSizeChange={(nextSize) => {
              startTransition(() => {
                setPageSize(nextSize);
                setPage(1);
              });
            }}
          />
        </div>
      )}

      {/* Modal fallback when editing from Popover */}
      <Modal
        open={Boolean(editingOutlet)}
        onClose={() => setEditingOutlet(null)}
        maxWidthClass="max-w-md"
      >
        {editingOutlet && (
          <>
            <ModalHeader
              title={`Edit Outlet #${editingOutlet.outletNumber}`}
              description={editingOutlet.pduName}
              onClose={() => setEditingOutlet(null)}
            />
            <form onSubmit={handleModalSave} className="flex flex-col gap-4 p-6">
              <FormAlert message={modalError} />
              <FormField id="dash-edit-label" label="Outlet Label">
                <TextInput
                  id="dash-edit-label"
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                />
              </FormField>
              <FormField id="dash-edit-device" label="Connected Device Name">
                <TextInput
                  id="dash-edit-device"
                  value={editDevice}
                  onChange={(e) => setEditDevice(e.target.value)}
                />
              </FormField>
              <FormField
                id="dash-edit-mac"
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
                  id="dash-edit-mac"
                  mono
                  invalid={Boolean(modalError)}
                  placeholder={DEFAULT_OUTLET_MAC_DISPLAY}
                  value={editMac}
                  onChange={(e) => setEditMac(formatMacInput(e.target.value))}
                />
              </FormField>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setEditingOutlet(null)}>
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
    </div>
  );
}
