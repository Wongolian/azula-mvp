"use client";

import { startTransition, useMemo, useState } from "react";
import { Edit3, Plus, Search, Server, Trash2, X } from "lucide-react";
import { getModelDisplayInfo } from "@/lib/pdu-models";
import { getPduOnlineMeta } from "@/lib/ui-helpers";
import { EmptyState } from "../ui/EmptyState";
import { PaginationBar } from "../ui/PaginationBar";
import { Badge, Button } from "../ui/primitives";
import type { PduItem } from "./types";

interface AdminPdusTabProps {
  pdus: PduItem[];
  onAddPdu: () => void;
  onEditPdu: (pdu: PduItem) => void;
  onDeletePdu: (id: string, name: string) => void;
}

export function AdminPdusTab({
  pdus,
  onAddPdu,
  onEditPdu,
  onDeletePdu,
}: AdminPdusTabProps) {
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "online" | "offline">("all");
  const [tagFilter, setTagFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of pdus) {
      for (const t of p.tags ?? []) {
        if (t.trim()) set.add(t.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [pdus]);

  const onlineCount = useMemo(() => pdus.filter((p) => p.isOnline).length, [pdus]);
  const offlineCount = pdus.length - onlineCount;

  const filteredPdus = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return pdus.filter((p) => {
      if (statusFilter === "online" && !p.isOnline) return false;
      if (statusFilter === "offline" && p.isOnline) return false;
      if (tagFilter && !(p.tags ?? []).includes(tagFilter)) return false;
      if (!q) return true;
      const info = getModelDisplayInfo(p.model, p.vendorOidProfile);
      return (
        p.name.toLowerCase().includes(q) ||
        (p.fqdn ?? "").toLowerCase().includes(q) ||
        (p.ip ?? "").toLowerCase().includes(q) ||
        (p.location ?? "").toLowerCase().includes(q) ||
        info.manufacturer.toLowerCase().includes(q) ||
        info.modelLabel.toLowerCase().includes(q) ||
        info.typeLabel.toLowerCase().includes(q) ||
        (p.tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [pdus, filter, statusFilter, tagFilter]);

  const totalPages = Math.max(Math.ceil(filteredPdus.length / pageSize), 1);
  const safePage = Math.min(page, totalPages);
  const pagedPdus = filteredPdus.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const hasActiveFilters = Boolean(
    filter.trim() || statusFilter !== "all" || tagFilter
  );

  function clearFilters() {
    setFilter("");
    setStatusFilter("all");
    setTagFilter("");
    setPage(1);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xs dark:border-zinc-800/90 dark:bg-zinc-900/90">
        {/* Integrated Toolbar */}
        <div className="flex flex-col gap-3 border-b border-zinc-200 px-4 py-3 lg:flex-row lg:items-center lg:justify-between dark:border-zinc-800/80">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
              />
              <input
                type="search"
                aria-label="Filter PDUs"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="Filter by name, hostname, model, or tag…"
                className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-8 text-sm text-zinc-950 placeholder-zinc-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:bg-zinc-950"
              />
              {filter && (
                <button
                  type="button"
                  aria-label="Clear PDU search"
                  onClick={() => {
                    setFilter("");
                    setPage(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Filter PDUs by status"
              className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-950"
            >
              {(
                [
                  { key: "all", label: `All (${pdus.length})` },
                  { key: "online", label: `Online (${onlineCount})` },
                  { key: "offline", label: `Offline (${offlineCount})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={statusFilter === opt.key}
                  onClick={() => {
                    setStatusFilter(opt.key);
                    setPage(1);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    statusFilter === opt.key
                      ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-white"
                      : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {availableTags.length > 0 && (
              <select
                aria-label="Filter PDUs by tag"
                value={tagFilter}
                onChange={(e) => {
                  setTagFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-800 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
              >
                <option value="">All Tags</option>
                {availableTags.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            )}
          </div>

          <Button onClick={onAddPdu} className="shrink-0">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add PDU
          </Button>
        </div>

        {/* Bounded Scroll Table */}
        <div className="max-h-[calc(100vh-22rem)] min-h-[300px] overflow-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-left text-sm dark:divide-zinc-800/80">
            <thead className="sticky top-0 z-10 border-b border-zinc-200 bg-zinc-50/95 text-xs font-medium text-zinc-500 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:text-zinc-400">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Name
                </th>
                <th scope="col" className="px-4 py-3">
                  Hostname
                </th>
                <th scope="col" className="px-4 py-3">
                  Hardware Model
                </th>
                <th scope="col" className="px-4 py-3">
                  Tags
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/60">
              {pagedPdus.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      icon={<Server className="h-5 w-5" />}
                      title={
                        hasActiveFilters
                          ? "No PDUs match your filters"
                          : "No PDUs configured"
                      }
                      description={
                        hasActiveFilters
                          ? "Try adjusting your search or clearing the active status and tag filters."
                          : "Onboard your first PDU to begin managing outlets and access grants."
                      }
                      action={
                        hasActiveFilters ? (
                          <Button size="sm" variant="outline" onClick={clearFilters}>
                            Clear Filters
                          </Button>
                        ) : (
                          <Button size="sm" onClick={onAddPdu}>
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Add PDU
                          </Button>
                        )
                      }
                    />
                  </td>
                </tr>
              ) : (
                pagedPdus.map((p) => {
                  const info = getModelDisplayInfo(p.model, p.vendorOidProfile);
                  const onlineMeta = getPduOnlineMeta(p.isOnline);
                  return (
                    <tr
                      key={p.id}
                      className="table-row-cv transition-colors hover:bg-zinc-50/80 dark:hover:bg-zinc-800/35"
                    >
                      <td className="px-4 py-3">
                        <div className="flex flex-col">
                          <span className="font-medium text-zinc-950 dark:text-white">
                            {p.name}
                          </span>
                          {p.location ? (
                            <span className="text-xs text-zinc-500 dark:text-zinc-400">
                              {p.location}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-zinc-700 dark:text-zinc-300">
                        <div>{p.fqdn ?? p.ip ?? "—"}</div>
                        {p.fqdn && p.ip && (
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {p.ip}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="font-medium text-zinc-900 dark:text-zinc-100">
                          {info.manufacturer} · {info.modelLabel}
                        </div>
                        <div className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                          {info.typeLabel} · {p.outletCount} outlets
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {p.tags && p.tags.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {p.tags.map((tag) => (
                              <Badge key={tag} variant="indigo">
                                {tag}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-zinc-400 dark:text-zinc-500">
                            —
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge variant={onlineMeta.variant}>
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${onlineMeta.dotClass}`}
                            aria-hidden="true"
                          />
                          {onlineMeta.label}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => onEditPdu(p)}
                            aria-label={`Edit PDU ${p.name}`}
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => onDeletePdu(p.id, p.name)}
                            aria-label={`Delete PDU ${p.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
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
  );
}
