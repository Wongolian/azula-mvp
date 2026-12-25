"use client";

import { Fragment, startTransition, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Filter,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { downloadCsvExport } from "@/lib/download-export";
import {
  formatAuditActionLabel,
  getAuditOutcomeMeta,
  SYSTEM_AUDIT_ACTION_GROUPS,
} from "@/lib/ui-helpers";
import { EmptyState } from "./ui/EmptyState";
import { PaginationBar } from "./ui/PaginationBar";
import { TableRowsSkeleton } from "./ui/Skeleton";
import { useToast } from "./ui/ToastProvider";
import { Badge, Button } from "./ui/primitives";

export interface AuditLogRow {
  id: number;
  actorSub: string;
  actorEmail: string;
  pduId: string | null;
  pduName: string | null;
  outletId: string | null;
  outletNumber: number | null;
  action: string;
  success: boolean;
  details: Record<string, unknown> | null;
  errorMessage: string | null;
  createdAt: string | Date;
}

interface AuditLogClientProps {
  initialLogs: AuditLogRow[];
}

type OutcomeFilter = "all" | "success" | "warning" | "failed";

export function AuditLogClient({ initialLogs }: AuditLogClientProps) {
  const [logs, setLogs] = useState<AuditLogRow[]>(initialLogs);
  const [actor, setActor] = useState("");
  const [action, setAction] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const toast = useToast();

  function toggleExpanded(id: number) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const outcomeCounts = useMemo(() => {
    let success = 0;
    let warning = 0;
    let failed = 0;
    for (const log of logs) {
      const meta = getAuditOutcomeMeta(log.success, log.details);
      if (meta.label === "Failed") failed += 1;
      else if (meta.label === "Warning") warning += 1;
      else success += 1;
    }
    return { total: logs.length, success, warning, failed };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    if (outcomeFilter === "all") return logs;
    return logs.filter((log) => {
      const meta = getAuditOutcomeMeta(log.success, log.details);
      if (outcomeFilter === "failed") return meta.label === "Failed";
      if (outcomeFilter === "warning") return meta.label === "Warning";
      return meta.label === "Success";
    });
  }, [logs, outcomeFilter]);

  const totalPages = Math.max(Math.ceil(filteredLogs.length / pageSize), 1);
  const safePage = Math.min(page, totalPages);
  const pagedLogs = filteredLogs.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const hasActiveFilters = Boolean(
    actor.trim() || action || outcomeFilter !== "all" || from || to
  );

  async function fetchLogs(overrides?: {
    actor?: string;
    action?: string;
    from?: string;
    to?: string;
  }) {
    const nextActor = (overrides?.actor ?? actor).trim();
    const nextAction = overrides?.action ?? action;
    const nextFrom = overrides?.from ?? from;
    const nextTo = overrides?.to ?? to;

    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (nextActor) params.set("actor", nextActor);
      if (nextAction) params.set("action", nextAction);
      if (nextFrom) params.set("from", nextFrom);
      if (nextTo) params.set("to", nextTo);

      const res = await fetch(`/api/admin/audit?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(
          "Failed to Load Audit Log",
          err.error ?? `Request failed (${res.status}).`
        );
        return;
      }
      const data = await res.json();
      setLogs(data.logs ?? []);
      setPage(1);
      setExpandedIds(new Set());
    } catch {
      toast.error("Failed to Load Audit Log", "Network error while querying audit logs.");
    } finally {
      setLoading(false);
    }
  }

  async function applyFilters(e: React.FormEvent) {
    e.preventDefault();
    await fetchLogs();
  }

  async function resetFilters() {
    setActor("");
    setAction("");
    setOutcomeFilter("all");
    setFrom("");
    setTo("");
    setPage(1);
    setExpandedIds(new Set());
    await fetchLogs({ actor: "", action: "", from: "", to: "" });
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const { truncated, rowCount, limit } = await downloadCsvExport(
        {
          dataset: "audit",
          columns: [
            "createdAt",
            "actorEmail",
            "actorSub",
            "action",
            "pduName",
            "outletNumber",
            "success",
            "errorMessage",
            "details",
          ],
          filters: {
            ...(actor.trim() ? { actor: actor.trim() } : {}),
            ...(action ? { action } : {}),
            ...(from ? { from } : {}),
            ...(to ? { to } : {}),
          },
        },
        `azula-audit-${new Date().toISOString().slice(0, 10)}.csv`
      );
      if (truncated) {
        toast.warning(
          "Audit Log Exported (Truncated)",
          `Reached the ${limit}-row export limit (${rowCount ?? limit} rows). Narrow your filters to export all records.`
        );
      } else {
        toast.success(
          "Audit Log Exported",
          `Downloaded ${rowCount ?? ""} audit rows with active filters.`
        );
      }
    } catch (err) {
      toast.error(
        "CSV Export Failed",
        err instanceof Error ? err.message : "Unable to generate export."
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Compact Console Header + Outcome Summary */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            Audit Log
          </h1>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
            Immutable trail of outlet power actions, PDU reboots, and admin
            mutations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex items-baseline gap-1.5">
            <span className="text-base font-semibold tabular-nums text-zinc-950 dark:text-white">
              {outcomeCounts.total.toLocaleString()}
            </span>
            <span>events</span>
          </div>
          <span
            className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800"
            aria-hidden="true"
          />
          <div className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full bg-emerald-500"
              aria-hidden="true"
            />
            <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {outcomeCounts.success.toLocaleString()}
            </span>
            <span>succeeded</span>
          </div>
          <span
            className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800"
            aria-hidden="true"
          />
          <div className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full bg-amber-500"
              aria-hidden="true"
            />
            <span className="font-semibold tabular-nums text-amber-700 dark:text-amber-400">
              {outcomeCounts.warning.toLocaleString()}
            </span>
            <span>warnings</span>
          </div>
          {outcomeCounts.failed > 0 && (
            <>
              <span
                className="h-3.5 w-px bg-zinc-200 dark:bg-zinc-800"
                aria-hidden="true"
              />
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                {outcomeCounts.failed} failed
              </span>
            </>
          )}
        </div>
      </div>

      {/* Unified Card Shell */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xs dark:border-zinc-800/90 dark:bg-zinc-900/90">
        {/* Integrated Filter Toolbar */}
        <form
          onSubmit={applyFilters}
          className="flex flex-col gap-3 border-b border-zinc-200 px-4 py-3 xl:flex-row xl:items-center xl:justify-between dark:border-zinc-800/80"
        >
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
              />
              <input
                type="search"
                aria-label="Filter by actor email or subject"
                value={actor}
                onChange={(e) => setActor(e.target.value)}
                placeholder="Filter by actor email or sub…"
                className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-8 text-sm text-zinc-950 placeholder-zinc-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:bg-zinc-950"
              />
              {actor && (
                <button
                  type="button"
                  aria-label="Clear actor filter"
                  onClick={() => setActor("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="Filter by system action"
              value={action}
              onChange={(e) => {
                const nextAction = e.target.value;
                setAction(nextAction);
                void fetchLogs({ action: nextAction });
              }}
              className="h-9 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm font-medium text-zinc-800 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="">All Actions</option>
              {SYSTEM_AUDIT_ACTION_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.actions.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            <div
              role="group"
              aria-label="Filter by outcome"
              className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-950"
            >
              {(
                [
                  { key: "all", label: "All" },
                  { key: "success", label: "Success" },
                  { key: "warning", label: "Warning" },
                  { key: "failed", label: "Failed" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={outcomeFilter === opt.key}
                  onClick={() => {
                    setOutcomeFilter(opt.key);
                    setPage(1);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    outcomeFilter === opt.key
                      ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-white"
                      : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label="From date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="h-9 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-sm text-zinc-800 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
              />
              <span className="text-xs text-zinc-400" aria-hidden="true">
                –
              </span>
              <input
                type="date"
                aria-label="To date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="h-9 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-sm text-zinc-800 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
              />
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button type="submit" disabled={loading}>
              {loading ? (
                <RefreshCw
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Apply
            </Button>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="outline"
                disabled={loading}
                onClick={resetFilters}
              >
                Reset
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={exporting}
              onClick={handleExportCsv}
              title="Export filtered audit logs to CSV"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting ? "Exporting…" : "Export CSV"}
            </Button>
          </div>
        </form>

        {/* Bounded Scroll Table */}
        <div className="max-h-[calc(100vh-22rem)] min-h-[300px] overflow-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-left text-sm dark:divide-zinc-800/80">
            <thead className="sticky top-0 z-10 border-b border-zinc-200 bg-zinc-50/95 text-xs font-medium text-zinc-500 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:text-zinc-400">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Timestamp
                </th>
                <th scope="col" className="px-4 py-3">
                  Actor
                </th>
                <th scope="col" className="px-4 py-3">
                  Action
                </th>
                <th scope="col" className="px-4 py-3">
                  Target
                </th>
                <th scope="col" className="px-4 py-3">
                  Outcome
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Details
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/60">
              {loading ? (
                <TableRowsSkeleton rows={6} columns={6} />
              ) : pagedLogs.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      icon={<FileText className="h-5 w-5" />}
                      title="No Audit Entries Found"
                      description="No audit events match your current actor, action, outcome, or date filters."
                      action={
                        hasActiveFilters ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={resetFilters}
                          >
                            Reset Filters
                          </Button>
                        ) : undefined
                      }
                    />
                  </td>
                </tr>
              ) : (
                pagedLogs.map((log) => {
                  const outcome = getAuditOutcomeMeta(log.success, log.details);
                  const isExpanded = expandedIds.has(log.id);
                  const hasDetails = Boolean(log.errorMessage || log.details);
                  return (
                    <Fragment key={log.id}>
                      <tr className="table-row-cv transition-colors hover:bg-zinc-50/80 dark:hover:bg-zinc-800/35">
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                          <time
                            dateTime={new Date(log.createdAt).toISOString()}
                            suppressHydrationWarning
                          >
                            {new Date(log.createdAt).toLocaleString()}
                          </time>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-zinc-950 dark:text-white">
                            {log.actorEmail}
                          </div>
                          <div className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                            {log.actorSub}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="font-medium text-zinc-950 dark:text-zinc-100">
                            {formatAuditActionLabel(log.action)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-zinc-700 dark:text-zinc-300">
                          {log.pduName ?? (
                            <span className="text-zinc-400 dark:text-zinc-500">
                              —
                            </span>
                          )}
                          {log.outletNumber ? ` · #${log.outletNumber}` : ""}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge variant={outcome.variant}>{outcome.label}</Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {hasDetails ? (
                            <Button
                              size="sm"
                              variant="outline"
                              aria-expanded={isExpanded}
                              aria-controls={`audit-details-${log.id}`}
                              onClick={() => toggleExpanded(log.id)}
                            >
                              {isExpanded ? (
                                <ChevronDown
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ChevronRight
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              )}
                              {isExpanded ? "Hide" : "Details"}
                            </Button>
                          ) : (
                            <span className="text-xs text-zinc-400 dark:text-zinc-500">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                      {isExpanded && hasDetails && (
                        <tr
                          id={`audit-details-${log.id}`}
                          className="bg-zinc-50/70 dark:bg-zinc-950/60"
                        >
                          <td colSpan={6} className="px-4 py-3">
                            <div className="flex flex-col gap-2 text-xs">
                              <div className="flex flex-wrap items-center gap-3 text-zinc-600 dark:text-zinc-400">
                                <span>
                                  Action code:{" "}
                                  <code className="rounded bg-zinc-200/70 px-1.5 py-0.5 font-mono text-xs text-zinc-900 dark:bg-zinc-800 dark:text-zinc-200">
                                    {log.action}
                                  </code>
                                </span>
                                {log.details &&
                                typeof log.details.mode === "string" ? (
                                  <span>
                                    Mode:{" "}
                                    <code className="font-mono text-zinc-900 dark:text-zinc-200">
                                      {log.details.mode}
                                    </code>
                                  </span>
                                ) : null}
                              </div>
                              {log.errorMessage && (
                                <p className="rounded-lg border border-rose-500/25 bg-rose-50 px-3 py-2 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                                  {log.errorMessage}
                                </p>
                              )}
                              {log.details &&
                                typeof log.details.warning === "string" && (
                                  <p className="rounded-lg border border-amber-500/25 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                                    {log.details.warning}
                                  </p>
                                )}
                              {log.details && (
                                <pre className="overflow-x-auto rounded-lg border border-zinc-200 bg-white p-3 font-mono text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                                  {JSON.stringify(log.details, null, 2)}
                                </pre>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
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
        total={filteredLogs.length}
        totalPages={totalPages}
        itemLabel="events"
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
