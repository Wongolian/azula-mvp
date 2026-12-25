"use client";

import { useState } from "react";
import { Activity, Calendar, Filter, RefreshCw, User } from "lucide-react";
import { FormField, TextInput } from "./ui/FormFields";
import { Button } from "./ui/primitives";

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

        <Button
          type="submit"
          disabled={loading}
          className="h-[38px] w-full sm:col-span-2 lg:col-span-1"
        >
          {loading ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Filter className="h-3.5 w-3.5" />
          )}
          Filter Logs
        </Button>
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
              {logs.map((log) => (
                <tr
                  key={log.id}
                  className="table-row-cv transition hover:bg-zinc-50 dark:hover:bg-zinc-900/80"
                >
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
                  <td className="whitespace-nowrap px-4 py-3 font-mono font-medium text-blue-600 dark:text-blue-400">
                    {log.action}
                  </td>
                  <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                    {log.pduName ?? "—"}
                    {log.outletNumber ? ` #${log.outletNumber}` : ""}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 font-medium ${
                        log.success
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                      }`}
                    >
                      {log.success ? "SUCCESS" : "FAILED"}
                    </span>
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                    {log.errorMessage ?? (log.details ? JSON.stringify(log.details) : "—")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
