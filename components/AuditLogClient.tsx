"use client";

import { Fragment, useState } from "react";
import {
  Activity,
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Filter,
  RefreshCw,
  User,
} from "lucide-react";
import { downloadCsvExport } from "@/lib/download-export";
import { formatAuditActionLabel, getAuditOutcomeMeta } from "@/lib/ui-helpers";
import { EmptyState } from "./ui/EmptyState";
import { FormField, TextInput } from "./ui/FormFields";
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

export function AuditLogClient({ initialLogs }: AuditLogClientProps) {
  const [logs, setLogs] = useState<AuditLogRow[]>(initialLogs);
  const [actor, setActor] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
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
            ...(action.trim() ? { action: action.trim() } : {}),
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

  async function applyFilters(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (actor.trim()) params.set("actor", actor.trim());
      if (action.trim()) params.set("action", action.trim());
      if (from) params.set("from", from);
      if (to) params.set("to", to);

      const res = await fetch(`/api/admin/audit?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white">
          Audit Log
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Immutable trail of outlet power actions, PDU reboots, and admin mutations.
        </p>
      </div>

      <form
        onSubmit={applyFilters}
        className="grid items-end gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-2xs sm:grid-cols-2 lg:grid-cols-5 dark:border-zinc-800 dark:bg-zinc-900/60"
      >
        <FormField id="audit-actor" label="Actor">
          <TextInput
            id="audit-actor"
            leadingIcon={<User className="h-3.5 w-3.5" />}
            placeholder="Email or sub..."
            value={actor}
            onChange={(e) => setActor(e.target.value)}
          />
        </FormField>

        <FormField id="audit-action" label="Action">
          <TextInput
            id="audit-action"
            mono
            leadingIcon={<Activity className="h-3.5 w-3.5" />}
            placeholder="e.g. OUTLET_OFF"
            value={action}
            onChange={(e) => setAction(e.target.value)}
          />
        </FormField>

        <FormField id="audit-from" label="From">
          <TextInput
            id="audit-from"
            type="date"
            leadingIcon={<Calendar className="h-3.5 w-3.5" />}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </FormField>

        <FormField id="audit-to" label="To">
          <TextInput
            id="audit-to"
            type="date"
            leadingIcon={<Calendar className="h-3.5 w-3.5" />}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </FormField>

        <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
          <Button
            type="submit"
            disabled={loading}
            className="h-9.5 flex-1"
          >
            {loading ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Filter className="h-3.5 w-3.5" />
            )}
            Filter
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={exporting}
            onClick={handleExportCsv}
            className="h-9.5"
            title="Export filtered audit logs to CSV"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
        </div>
      </form>

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-xs dark:divide-zinc-800">
            <thead className="bg-zinc-50 text-left uppercase text-zinc-500 dark:bg-zinc-950/70 dark:text-zinc-400">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Result</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
              {loading ? (
                <TableRowsSkeleton rows={6} columns={6} />
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      icon={<FileText className="h-5 w-5" />}
                      title="No Audit Entries Found"
                      description="No audit events match your current actor, action, or date filters."
                      action={
                        (actor || action || from || to) ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setActor("");
                              setAction("");
                              setFrom("");
                              setTo("");
                              setLogs(initialLogs);
                            }}
                          >
                            Reset Filters
                          </Button>
                        ) : undefined
                      }
                    />
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const outcome = getAuditOutcomeMeta(log.success, log.details);
                  const isExpanded = expandedIds.has(log.id);
                  const hasDetails = Boolean(log.errorMessage || log.details);
                  return (
                    <Fragment key={log.id}>
                      <tr className="table-row-cv transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/80">
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-500 dark:text-zinc-400">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-zinc-950 dark:text-white">
                            {log.actorEmail}
                          </div>
                          <div className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                            {log.actorSub}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="font-medium text-zinc-950 dark:text-zinc-100">
                            {formatAuditActionLabel(log.action)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                          {log.pduName ?? "—"}
                          {log.outletNumber ? ` #${log.outletNumber}` : ""}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge variant={outcome.variant}>{outcome.label}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          {hasDetails ? (
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              aria-controls={`audit-details-${log.id}`}
                              onClick={() => toggleExpanded(log.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>{isExpanded ? "Hide" : "Inspect"}</span>
                            </button>
                          ) : (
                            <span className="text-zinc-400 dark:text-zinc-500">—</span>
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
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
                                <span>Action code:</span>
                                <code className="rounded bg-zinc-200/70 px-1.5 py-0.5 font-mono text-zinc-900 dark:bg-zinc-800 dark:text-zinc-200">
                                  {log.action}
                                </code>
                              </div>
                              {log.errorMessage && (
                                <p className="rounded-md border border-rose-500/25 bg-rose-50 px-2.5 py-1.5 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
                                  {log.errorMessage}
                                </p>
                              )}
                              {log.details && (
                                <pre className="max-h-48 overflow-auto rounded-lg border border-zinc-200 bg-white p-2.5 font-mono text-[11px] text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                                  {JSON.stringify(log.details, null, 2)}
                                </pre>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                }))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
