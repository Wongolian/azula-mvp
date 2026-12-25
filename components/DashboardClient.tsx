"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import type {
  AccessibleOutletRow,
  AccessiblePduSummary,
  PaginatedOutletsResult,
  PaginatedPdusResult,
} from "@/lib/authz";
import {
  DEFAULT_OUTLET_MAC_DISPLAY,
  formatMacDisplay,
  formatMacInput,
} from "@/lib/mac";
import { BulkActionToolbar } from "./dashboard/BulkActionToolbar";
import { BulkPowerConfirmationModal } from "./dashboard/BulkPowerConfirmationModal";
import { DashboardToolbar } from "./dashboard/DashboardToolbar";
import { OutletInspector } from "./dashboard/OutletInspector";
import { OutletTable } from "./dashboard/OutletTable";
import { PduInspector } from "./dashboard/PduInspector";
import { PduTable } from "./dashboard/PduTable";
import {
  applyOutletUpdateIfSelected,
  MAX_BULK_SELECTION,
  syncBulkSelectionMap,
  toBulkMeta,
  type BulkExecutionSummary,
  type BulkSelectedOutletMeta,
  type DashboardView,
  type SortDir,
  type SortKey,
  type StatusFilter,
} from "./dashboard/types";
import { FormAlert } from "./ui/FormAlert";
import { FormField, TextInput } from "./ui/FormFields";
import { PaginationBar } from "./ui/PaginationBar";
import { ResponsiveInspector } from "./ui/ResponsiveInspector";
import { useToast } from "./ui/ToastProvider";
import { Button, Modal, ModalHeader } from "./ui/primitives";
import { computeOutletDistribution } from "@/lib/ui-helpers";

interface DashboardClientProps {
  initialOutletsPage: PaginatedOutletsResult;
  initialPdusPage: PaginatedPdusResult;
  initialView?: DashboardView;
  initialQuery?: string;
  initialStatus?: StatusFilter;
  initialTag?: string;
  initialSortKey?: SortKey;
  initialSortDir?: SortDir;
  initialPageSize?: number;
}

export function DashboardClient({
  initialOutletsPage,
  initialPdusPage,
  initialView = "outlets",
  initialQuery = "",
  initialStatus = "ALL",
  initialTag = "",
  initialSortKey = "pdu",
  initialSortDir = "asc",
  initialPageSize = 25,
}: DashboardClientProps) {
  const [view, setView] = useState<DashboardView>(initialView);
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [searchFocused, setSearchFocused] = useState(false);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialStatus);
  const [tagFilter, setTagFilter] = useState(initialTag);
  const [sortKey, setSortKey] = useState<SortKey>(initialSortKey);
  const [sortDir, setSortDir] = useState<SortDir>(initialSortDir);
  const [page, setPage] = useState(
    initialView === "outlets" ? initialOutletsPage.page : initialPdusPage.page
  );
  const [pageSize, setPageSize] = useState(initialPageSize);

  // Server-paginated state (never transfers full 4,000+ inventory to browser)
  const [outletsPage, setOutletsPage] =
    useState<PaginatedOutletsResult>(initialOutletsPage);
  const [pdusPage, setPdusPage] =
    useState<PaginatedPdusResult>(initialPdusPage);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Master-detail inspector state (always prefers latest row from outletsPage.items)
  const [selectedOutletFallback, setSelectedOutletFallback] =
    useState<AccessibleOutletRow | null>(null);
  const selectedOutlet = useMemo(() => {
    if (!selectedOutletFallback) return null;
    return (
      outletsPage.items.find((o) => o.id === selectedOutletFallback.id) ??
      selectedOutletFallback
    );
  }, [outletsPage.items, selectedOutletFallback]);
  const setSelectedOutlet = setSelectedOutletFallback;
  const [selectedPdu, setSelectedPdu] = useState<AccessiblePduSummary | null>(
    null
  );
  const [inspectorEditOpen, setInspectorEditOpen] = useState(false);
  const [inspLabel, setInspLabel] = useState("");
  const [inspDevice, setInspDevice] = useState("");
  const [inspMac, setInspMac] = useState("");
  const [inspectorError, setInspectorError] = useState<string | null>(null);

  const [busyOutletId, setBusyOutletId] = useState<string | null>(null);
  const [selectedBulkMap, setSelectedBulkMap] = useState<
    Map<string, BulkSelectedOutletMeta>
  >(new Map());
  const [bulkAction, setBulkAction] = useState<"ON" | "OFF" | "REBOOT" | null>(
    null
  );
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkSummary, setBulkSummary] = useState<BulkExecutionSummary | null>(
    null
  );
  const toast = useToast();

  // Quick edit modal from popover
  const [editingOutlet, setEditingOutlet] =
    useState<AccessibleOutletRow | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editDevice, setEditDevice] = useState("");
  const [editMac, setEditMac] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const didMountRef = useRef(false);
  const fetchIdRef = useRef(0);

  // Sync props if server re-renders (e.g. mock user switcher calls router.refresh())
  useEffect(() => {
    try {
      const saved = localStorage.getItem("azula-density");
      if (saved === "compact" || saved === "comfortable") {
        setDensity(saved);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    setOutletsPage(initialOutletsPage);
    setPdusPage(initialPdusPage);
  }, [initialOutletsPage, initialPdusPage]);

  // Debounce search query (220ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  // Keyboard "/" shortcut to focus search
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

  // Sync URL query params cleanly without triggering Next.js RSC navigations
  useEffect(() => {
    const sp = new URLSearchParams();
    if (view !== "outlets") sp.set("view", view);
    if (debouncedQuery.trim()) sp.set("q", debouncedQuery.trim());
    if (view === "outlets" && statusFilter !== "ALL") sp.set("status", statusFilter);
    if (tagFilter) sp.set("tag", tagFilter);
    if (view === "outlets" && sortKey !== "pdu") sp.set("sortKey", sortKey);
    if (view === "outlets" && sortDir !== "asc") sp.set("sortDir", sortDir);
    if (page > 1) sp.set("page", String(page));
    if (pageSize !== 25) sp.set("pageSize", String(pageSize));
    const qs = sp.toString();
    const nextUrl = qs ? `/?${qs}` : "/";
    window.history.replaceState(null, "", nextUrl);
  }, [view, debouncedQuery, statusFilter, tagFilter, sortKey, sortDir, page, pageSize]);

  // Fetch active page from server when filters/sort/pagination/view change
  const fetchActiveView = useCallback(
    async (signal?: AbortSignal) => {
      const requestId = ++fetchIdRef.current;
      setIsRefreshing(true);
      try {
        if (view === "outlets") {
          const sp = new URLSearchParams({
            page: String(page),
            pageSize: String(pageSize),
            sortKey,
            sortDir,
          });
          if (debouncedQuery.trim()) sp.set("q", debouncedQuery.trim());
          if (statusFilter !== "ALL") sp.set("status", statusFilter);
          if (tagFilter) sp.set("tag", tagFilter);

          const res = await fetch(`/api/outlets?${sp.toString()}`, { signal });
          if (!res.ok) throw new Error("Failed to load outlets");
          const data: PaginatedOutletsResult = await res.json();
          if (requestId === fetchIdRef.current) {
            setOutletsPage(data);
          }
        } else {
          const sp = new URLSearchParams({
            page: String(page),
            pageSize: String(pageSize),
          });
          if (debouncedQuery.trim()) sp.set("q", debouncedQuery.trim());
          if (tagFilter) sp.set("tag", tagFilter);

          const res = await fetch(`/api/pdu?${sp.toString()}`, { signal });
          if (!res.ok) throw new Error("Failed to load PDUs");
          const data = await res.json();
          if (requestId === fetchIdRef.current) {
            setPdusPage({
              items: data.pdus ?? [],
              total: Number(data.total ?? 0),
              page: Number(data.page ?? 1),
              pageSize: Number(data.pageSize ?? pageSize),
              totalPages: Math.max(Number(data.totalPages ?? 1), 1),
            });
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          toast.error("Failed to Refresh Inventory", "Keeping last loaded rows.");
        }
      } finally {
        if (requestId === fetchIdRef.current) {
          setIsRefreshing(false);
        }
      }
    },
    [view, page, pageSize, sortKey, sortDir, debouncedQuery, statusFilter, tagFilter, toast]
  );

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    const controller = new AbortController();
    fetchActiveView(controller.signal);
    return () => controller.abort();
  }, [fetchActiveView]);

  // Keep inspector fields synced when selecting or updating an outlet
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

  // Keep cross-page bulk selection metadata synchronized with latest outlet rows
  useEffect(() => {
    setSelectedBulkMap((prev) => syncBulkSelectionMap(prev, outletsPage.items));
  }, [outletsPage.items]);

  function toggleSort(key: SortKey) {
    setPage(1);
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  function toggleBulkOne(outlet: AccessibleOutletRow) {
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
        next.set(outlet.id, toBulkMeta(outlet));
      }
      return next;
    });
  }

  function toggleBulkAllVisible() {
    if (bulkSubmitting) return;
    const controllableVisible = outletsPage.items.filter(
      (o) => o.effectiveRole === "outlet_power" || o.effectiveRole === "pdu_power"
    );
    const allSelected =
      controllableVisible.length > 0 &&
      controllableVisible.every((o) => selectedBulkMap.has(o.id));

    setSelectedBulkMap((prev) => {
      const next = new Map(prev);
      if (allSelected) {
        for (const o of controllableVisible) next.delete(o.id);
        return next;
      }
      let capped = false;
      for (const o of controllableVisible) {
        if (next.has(o.id)) continue;
        if (next.size >= MAX_BULK_SELECTION) {
          capped = true;
          break;
        }
        next.set(o.id, toBulkMeta(o));
      }
      if (capped) {
        toast.warning(
          "Selection Limit Reached",
          `Selected up to the maximum of ${MAX_BULK_SELECTION} outlets.`
        );
      }
      return next;
    });
  }

  async function runOutletPower(
    outlet: AccessibleOutletRow,
    action: "ON" | "OFF" | "REBOOT"
  ) {
    if (busyOutletId === outlet.id) return;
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

      const nextStatus: string = data.outlet.status;
      setOutletsPage((prev) => ({
        ...prev,
        items: prev.items.map((o) =>
          o.id === outlet.id
            ? {
                ...o,
                status: nextStatus,
                statusUpdatedAt: data.outlet.statusUpdatedAt,
              }
            : o
        ),
      }));
      setSelectedOutlet((prev) =>
        applyOutletUpdateIfSelected(prev, outlet.id, {
          status: nextStatus,
          statusUpdatedAt: data.outlet.statusUpdatedAt,
        })
      );
      setSelectedBulkMap((prev) =>
        syncBulkSelectionMap(prev, [{ id: outlet.id, status: nextStatus }])
      );

      const actionVerb =
        action === "ON"
          ? "Powered On"
          : action === "OFF"
            ? "Powered Off"
            : "Reboot Initiated";
      if (data.result?.warning) {
        toast.warning(
          `${outlet.label || `Outlet #${outlet.outletNumber}`} ${actionVerb} (With Warning)`,
          data.result.warning
        );
      } else {
        toast.success(
          `${outlet.label || `Outlet #${outlet.outletNumber}`} ${actionVerb}`,
          outlet.pduName
        );
      }

      // Refresh aggregate KPIs in the background
      fetchActiveView();
    } catch (err) {
      toast.error(
        "Outlet Power Command Failed",
        err instanceof Error ? err.message : `Unable to reach ${outlet.pduName}.`
      );
    } finally {
      setBusyOutletId(null);
    }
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

      setOutletsPage((prev) => ({
        ...prev,
        items: prev.items.map((o) => {
          const r = resultMap.get(o.id);
          return r?.ok && r.status ? { ...o, status: r.status } : o;
        }),
      }));

      setSelectedOutletFallback((prev) => {
        if (!prev) return null;
        const r = resultMap.get(prev.id);
        return r?.ok && r.status ? { ...prev, status: r.status } : prev;
      });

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
          `Updated ${totalOk} outlet${totalOk === 1 ? "" : "s"}.`
        );
      }

      fetchActiveView();
    } catch (err) {
      toast.error(
        "Bulk Power Command Failed",
        err instanceof Error ? err.message : "Unable to execute bulk action."
      );
    } finally {
      setBulkSubmitting(false);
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
    outlet: AccessibleOutletRow,
    payload: {
      label: string;
      connectedDeviceName: string;
      connectedMac: string | null;
    },
    source: "modal" | "inspector"
  ) {
    if (savingEdit) return;
    setSavingEdit(true);
    if (source === "modal") setModalError(null);
    else setInspectorError(null);

    try {
      const res = await fetch(`/api/outlets/${outlet.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to update outlet");
      }

      setOutletsPage((prev) => ({
        ...prev,
        items: prev.items.map((o) =>
          o.id === outlet.id
            ? {
                ...o,
                label: data.outlet.label,
                connectedDeviceName: data.outlet.connectedDeviceName,
                connectedMac: data.outlet.connectedMac,
              }
            : o
        ),
      }));

      setSelectedOutlet((prev) =>
        applyOutletUpdateIfSelected(prev, outlet.id, {
          label: data.outlet.label,
          connectedDeviceName: data.outlet.connectedDeviceName,
          connectedMac: data.outlet.connectedMac,
        })
      );

      setSelectedBulkMap((prev) =>
        syncBulkSelectionMap(prev, [
          {
            id: outlet.id,
            label: data.outlet.label,
            connectedDeviceName: data.outlet.connectedDeviceName,
          },
        ])
      );

      setEditingOutlet(null);
      if (source === "inspector" && selectedOutlet?.id === outlet.id) {
        setInspectorEditOpen(false);
      }
      toast.success(
        "Outlet Metadata Saved",
        `${data.outlet.label || `Outlet #${outlet.outletNumber}`} updated.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save changes";
      if (source === "modal") {
        setModalError(msg);
      } else {
        setInspectorError(msg);
      }
    } finally {
      setSavingEdit(false);
    }
  }

  function clearFilters() {
    setQuery("");
    setDebouncedQuery("");
    setStatusFilter("ALL");
    setTagFilter("");
    setPage(1);
  }

  const stats = outletsPage.stats;
  const dist = computeOutletDistribution(stats);
  const offlinePdus = Math.max(0, stats.totalPdus - stats.onlinePdus);

  const latestStatusTimestamp = useMemo(() => {
    let latestMs = 0;
    for (const o of outletsPage.items) {
      if (!o.statusUpdatedAt) continue;
      const ms = new Date(o.statusUpdatedAt).getTime();
      if (Number.isFinite(ms) && ms > latestMs) {
        latestMs = ms;
      }
    }
    if (latestMs <= 0) return null;
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(latestMs));
  }, [outletsPage.items]);

  const activeTotal =
    view === "outlets" ? outletsPage.total : pdusPage.total;
  const totalPages =
    view === "outlets" ? outletsPage.totalPages : pdusPage.totalPages;
  const currentPage = view === "outlets" ? outletsPage.page : pdusPage.page;
  const hasActiveFilters = Boolean(
    query.trim() || statusFilter !== "ALL" || tagFilter
  );
  const visibleOutletIds = useMemo(
    () => new Set(outletsPage.items.map((o) => o.id)),
    [outletsPage.items]
  );
  const selectedBulkList = useMemo(
    () => Array.from(selectedBulkMap.values()),
    [selectedBulkMap]
  );

  function toggleStatusQuickFilter(target: "ON" | "OFF" | "UNKNOWN") {
    setView("outlets");
    setPage(1);
    setStatusFilter((prev) => (prev === target ? "ALL" : target));
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Compact Console Header + Actionable Telemetry */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            Power Control
          </h1>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
            Select any row to inspect inline, or use quick controls directly.
            {latestStatusTimestamp ? (
              <span suppressHydrationWarning>
                {" "}· Last updated {latestStatusTimestamp}
              </span>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex items-baseline gap-1.5">
            <span className="text-base font-semibold tabular-nums text-zinc-950 dark:text-white">
              {stats.totalOutlets.toLocaleString()}
            </span>
            <span>outlets</span>
          </div>
          <span className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800" aria-hidden="true" />
          <button
            type="button"
            aria-pressed={view === "outlets" && statusFilter === "ON"}
            onClick={() => toggleStatusQuickFilter("ON")}
            title="Filter by powered ON outlets"
            className={`inline-flex items-baseline gap-1.5 rounded-md px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              view === "outlets" && statusFilter === "ON"
                ? "bg-emerald-50 ring-1 ring-emerald-500/30 dark:bg-emerald-500/15"
                : "hover:bg-zinc-100 dark:hover:bg-zinc-800/70"
            }`}
          >
            <span className="h-2 w-2 self-center rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="text-base font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {stats.onCount.toLocaleString()}
            </span>
            <span>on ({dist.onPct}%)</span>
          </button>
          <span className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800" aria-hidden="true" />
          <button
            type="button"
            aria-pressed={view === "outlets" && statusFilter === "OFF"}
            onClick={() => toggleStatusQuickFilter("OFF")}
            title="Filter by powered OFF outlets"
            className={`inline-flex items-baseline gap-1.5 rounded-md px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              view === "outlets" && statusFilter === "OFF"
                ? "bg-zinc-100 ring-1 ring-zinc-400/50 dark:bg-zinc-800 dark:ring-zinc-600"
                : "hover:bg-zinc-100 dark:hover:bg-zinc-800/70"
            }`}
          >
            <span className="h-2 w-2 self-center rounded-full bg-zinc-400 dark:bg-zinc-500" aria-hidden="true" />
            <span className="text-base font-semibold tabular-nums text-zinc-900 dark:text-zinc-200">
              {stats.offCount.toLocaleString()}
            </span>
            <span>off ({dist.offPct}%)</span>
          </button>
          <span className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800" aria-hidden="true" />
          <button
            type="button"
            aria-pressed={view === "outlets" && statusFilter === "UNKNOWN"}
            onClick={() => toggleStatusQuickFilter("UNKNOWN")}
            title="Filter by unknown status outlets"
            className={`inline-flex items-baseline gap-1.5 rounded-md px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              view === "outlets" && statusFilter === "UNKNOWN"
                ? "bg-amber-50 ring-1 ring-amber-500/35 dark:bg-amber-500/15"
                : "hover:bg-zinc-100 dark:hover:bg-zinc-800/70"
            }`}
          >
            <span className="h-2 w-2 self-center rounded-full bg-amber-500" aria-hidden="true" />
            <span className="text-base font-semibold tabular-nums text-amber-700 dark:text-amber-300">
              {stats.unknownCount.toLocaleString()}
            </span>
            <span>unknown{dist.unknownPct > 0 ? ` (${dist.unknownPct}%)` : ""}</span>
          </button>
          <div
            role="img"
            aria-label={dist.accessibleLabel}
            className="hidden h-1.5 w-20 self-center overflow-hidden rounded-full bg-zinc-200 sm:flex dark:bg-zinc-800"
          >
            {!dist.isEmpty && dist.onWidthPct > 0 && (
              <div
                className="h-full bg-emerald-500 transition-[width] duration-300"
                style={{ width: `${dist.onWidthPct}%` }}
              />
            )}
            {!dist.isEmpty && dist.offWidthPct > 0 && (
              <div
                className="h-full bg-zinc-400 transition-[width] duration-300 dark:bg-zinc-500"
                style={{ width: `${dist.offWidthPct}%` }}
              />
            )}
            {!dist.isEmpty && dist.unknownWidthPct > 0 && (
              <div
                className="h-full bg-amber-500 transition-[width] duration-300"
                style={{ width: `${dist.unknownWidthPct}%` }}
              />
            )}
          </div>
          <span className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800" aria-hidden="true" />
          <div className="flex items-baseline gap-2">
            <span className="text-base font-semibold tabular-nums text-zinc-950 dark:text-white">
              {stats.onlinePdus}
              <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                {" "}/ {stats.totalPdus}
              </span>
            </span>
            <span>PDUs online</span>
            {offlinePdus > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                {offlinePdus} offline
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Unified Console Workbench */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xs dark:border-zinc-800/90 dark:bg-zinc-900/90">
        <DashboardToolbar
          view={view}
          onViewChange={(nextView) => {
            setView(nextView);
            setPage(1);
            setSelectedOutlet(null);
            setSelectedPdu(null);
          }}
          query={query}
          onQueryChange={(nextQ) => {
            setQuery(nextQ);
            setPage(1);
          }}
          searchFocused={searchFocused}
          onSearchFocusChange={setSearchFocused}
          searchInputRef={searchInputRef}
          statusFilter={statusFilter}
          onStatusFilterChange={(nextStatus) => {
            setStatusFilter(nextStatus);
            setPage(1);
          }}
          tagFilter={tagFilter}
          onTagFilterChange={(nextTag) => {
            setTagFilter(nextTag);
            setPage(1);
          }}
          availableTags={outletsPage.availableTags}
          density={density}
          onToggleDensity={() =>
            setDensity((d) => {
              const next = d === "comfortable" ? "compact" : "comfortable";
              try {
                localStorage.setItem("azula-density", next);
              } catch {
                // Ignore storage errors
              }
              return next;
            })
          }
          isRefreshing={isRefreshing}
        />

        {view === "outlets" && (
          <BulkActionToolbar
            selectedCount={selectedBulkMap.size}
            disabled={bulkSubmitting}
            onClear={() => {
              if (!bulkSubmitting) setSelectedBulkMap(new Map());
            }}
            onAction={(action) => setBulkAction(action)}
          />
        )}

        {/* Flush Master-Detail Split */}
        <div className="flex flex-col xl:flex-row xl:divide-x xl:divide-zinc-200 dark:xl:divide-zinc-800/80">
          {view === "outlets" ? (
            <OutletTable
              outlets={outletsPage.items}
              selectedOutletId={selectedOutlet?.id ?? null}
              selectedBulkIds={new Set(selectedBulkMap.keys())}
              busyOutletId={busyOutletId}
              density={density}
              sortKey={sortKey}
              sortDir={sortDir}
              hasActiveFilters={hasActiveFilters}
              onToggleSort={toggleSort}
              onSelectOutlet={(o) => {
                setSelectedPdu(null);
                setSelectedOutlet(o);
              }}
              onToggleBulkOne={toggleBulkOne}
              onToggleBulkAllVisible={toggleBulkAllVisible}
              onPowerAction={runOutletPower}
              onEditMetadata={openEditModal}
              onClearFilters={clearFilters}
            />
          ) : (
            <PduTable
              pdus={pdusPage.items}
              selectedPduId={selectedPdu?.id ?? null}
              density={density}
              hasActiveFilters={hasActiveFilters}
              onSelectPdu={(p) => {
                setSelectedOutlet(null);
                setSelectedPdu(p);
              }}
              onClearFilters={clearFilters}
            />
          )}

          {view === "outlets" && (
            <ResponsiveInspector
              open={Boolean(selectedOutlet)}
              ariaLabel={
                selectedOutlet
                  ? `Outlet ${selectedOutlet.outletNumber} details`
                  : "Outlet details"
              }
              onClose={() => setSelectedOutlet(null)}
            >
              {selectedOutlet && (
                <OutletInspector
                  outlet={selectedOutlet}
                  busy={busyOutletId === selectedOutlet.id}
                  editOpen={inspectorEditOpen}
                  onToggleEdit={() => setInspectorEditOpen((prev) => !prev)}
                  inspLabel={inspLabel}
                  onInspLabelChange={setInspLabel}
                  inspDevice={inspDevice}
                  onInspDeviceChange={setInspDevice}
                  inspMac={inspMac}
                  onInspMacChange={setInspMac}
                  inspectorError={inspectorError}
                  savingEdit={savingEdit}
                  onPowerAction={(action) => runOutletPower(selectedOutlet, action)}
                  onSaveMetadata={() =>
                    saveOutletPatch(
                      selectedOutlet,
                      {
                        label: inspLabel,
                        connectedDeviceName: inspDevice,
                        connectedMac: inspMac.trim() ? inspMac.trim() : null,
                      },
                      "inspector"
                    )
                  }
                  onClose={() => setSelectedOutlet(null)}
                />
              )}
            </ResponsiveInspector>
          )}

          {view === "pdus" && (
            <ResponsiveInspector
              open={Boolean(selectedPdu)}
              ariaLabel={selectedPdu ? `PDU ${selectedPdu.name} details` : "PDU details"}
              onClose={() => setSelectedPdu(null)}
            >
              {selectedPdu && (
                <PduInspector
                  pdu={selectedPdu}
                  onSelectOutlet={(outlet) => {
                    setView("outlets");
                    setSelectedPdu(null);
                    setSelectedOutlet(outlet);
                  }}
                  onClose={() => setSelectedPdu(null)}
                />
              )}
            </ResponsiveInspector>
          )}
        </div>
      </div>

      {/* Pagination */}
      <PaginationBar
        page={currentPage}
        totalPages={totalPages}
        total={activeTotal}
        pageSize={pageSize}
        itemLabel={view === "outlets" ? "outlets" : "PDUs"}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />

      {/* Quick Edit Outlet Metadata Modal */}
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
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveOutletPatch(
                  editingOutlet,
                  {
                    label: editLabel,
                    connectedDeviceName: editDevice,
                    connectedMac: editMac.trim() ? editMac.trim() : null,
                  },
                  "modal"
                );
              }}
              className="flex flex-col gap-3.5 p-6"
            >
              {modalError && <FormAlert message={modalError} variant="error" />}

              <FormField id="modal-outlet-label" label="Outlet Label">
                <TextInput
                  id="modal-outlet-label"
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                />
              </FormField>

              <FormField id="modal-outlet-device" label="Connected Device Name">
                <TextInput
                  id="modal-outlet-device"
                  value={editDevice}
                  onChange={(e) => setEditDevice(e.target.value)}
                />
              </FormField>

              <FormField
                id="modal-outlet-mac"
                label="Connected MAC Address"
                labelAction={
                  <button
                    type="button"
                    onClick={() => setEditMac(DEFAULT_OUTLET_MAC_DISPLAY)}
                    className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Reset Default
                  </button>
                }
              >
                <TextInput
                  id="modal-outlet-mac"
                  mono
                  value={editMac}
                  onChange={(e) => setEditMac(formatMacInput(e.target.value))}
                  placeholder="11-22-33-44-55-66"
                />
              </FormField>

              <div className="mt-2 flex justify-end gap-2">
                <Button variant="outline" onClick={() => setEditingOutlet(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={savingEdit}>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingEdit ? "Saving…" : "Save"}
                </Button>
              </div>
            </form>
          </>
        )}
      </Modal>

      {/* Bulk Power Confirmation & Results Modal */}
      <BulkPowerConfirmationModal
        bulkAction={bulkAction}
        selectedOutlets={selectedBulkList}
        visibleOutletIds={visibleOutletIds}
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
    </div>
  );
}
