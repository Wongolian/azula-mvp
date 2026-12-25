"use client";

import Link from "next/link";
import { ExternalLink, Server } from "lucide-react";
import type { AccessiblePduSummary } from "@/lib/authz";
import { formatMacDisplay } from "@/lib/mac";
import { getModelDisplayInfo } from "@/lib/pdu-models";
import { getPduOnlineMeta, isNestedInteractiveEvent } from "@/lib/ui-helpers";
import { EmptyState } from "../ui/EmptyState";
import { CopyMacButton } from "../ui/MotionPrimitives";
import { Badge, Button } from "../ui/primitives";
import { ROLE_BADGE } from "./types";

interface PduTableProps {
  pdus: AccessiblePduSummary[];
  selectedPduId: string | null;
  density: "comfortable" | "compact";
  hasActiveFilters: boolean;
  onSelectPdu: (pdu: AccessiblePduSummary) => void;
  onClearFilters: () => void;
}

export function PduTable({
  pdus,
  selectedPduId,
  density,
  hasActiveFilters,
  onSelectPdu,
  onClearFilters,
}: PduTableProps) {
  const rowPy = density === "compact" ? "py-2" : "py-3";

  return (
    <div className="min-w-0 flex-1">
      {/* Mobile PDU Card List */}
      <div className="flex flex-col gap-2.5 p-3 md:hidden">
        {pdus.length === 0 ? (
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/50 dark:border-zinc-800/80 dark:bg-zinc-950/40">
            <EmptyState
              icon={<Server className="h-5 w-5" />}
              title="No PDUs match your filters"
              description="Try clearing your search query or adjusting the tag filter."
              action={
                hasActiveFilters ? (
                  <Button variant="outline" size="sm" onClick={onClearFilters}>
                    Clear Filters
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          pdus.map((pdu) => {
            const info = getModelDisplayInfo(pdu.model, pdu.vendorOidProfile);
            const isSelected = selectedPduId === pdu.id;
            const onlineMeta = getPduOnlineMeta(pdu.isOnline);
            return (
              <div
                key={pdu.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectPdu(pdu)}
                onKeyDown={(e) => {
                  if (isNestedInteractiveEvent(e.target, e.currentTarget)) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectPdu(pdu);
                  }
                }}
                className={`rounded-xl border p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  isSelected
                    ? "border-blue-500/50 bg-blue-50/70 dark:border-blue-500/40 dark:bg-blue-500/10"
                    : "border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-zinc-900/90"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                      {pdu.name}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {info.manufacturer} {info.modelLabel} · {pdu.outletCount} outlets
                    </p>
                  </div>
                  <Badge variant={onlineMeta.variant}>
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${onlineMeta.dotClass}`}
                      aria-hidden="true"
                    />
                    {onlineMeta.label}
                  </Badge>
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                  <span className="font-mono">{pdu.fqdn ?? pdu.ip ?? "—"}</span>
                  <Link
                    href={`/pdu/${pdu.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Open PDU →
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop PDU Table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 z-10 border-b border-zinc-200 bg-zinc-50/95 text-xs font-medium text-zinc-500 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:text-zinc-400">
            <tr>
              <th scope="col" className="px-4 py-3">
                PDU Name
              </th>
              <th scope="col" className="px-4 py-3">
                Hostname
              </th>
              <th scope="col" className="px-4 py-3">
                MAC
              </th>
              <th scope="col" className="px-4 py-3">
                Hardware Model
              </th>
              <th scope="col" className="px-4 py-3">
                Location
              </th>
              <th scope="col" className="px-4 py-3">
                Tags
              </th>
              <th scope="col" className="px-4 py-3">
                Access
              </th>
              <th scope="col" className="px-4 py-3">
                Status
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                Open
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/60">
            {pdus.length === 0 ? (
              <tr>
                <td colSpan={9}>
                  <EmptyState
                    icon={<Server className="h-5 w-5" />}
                    title="No PDUs match your filters"
                    description="Try clearing your search query or adjusting the tag filter."
                    action={
                      hasActiveFilters ? (
                        <Button variant="outline" size="sm" onClick={onClearFilters}>
                          Clear Filters
                        </Button>
                      ) : undefined
                    }
                  />
                </td>
              </tr>
            ) : (
              pdus.map((pdu) => {
                const info = getModelDisplayInfo(pdu.model, pdu.vendorOidProfile);
                const isSelected = selectedPduId === pdu.id;
                const onlineMeta = getPduOnlineMeta(pdu.isOnline);
                return (
                  <tr
                    key={pdu.id}
                    tabIndex={0}
                    onClick={() => onSelectPdu(pdu)}
                    onKeyDown={(e) => {
                      if (isNestedInteractiveEvent(e.target, e.currentTarget)) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectPdu(pdu);
                      }
                    }}
                    className={`table-row-cv cursor-pointer border-l-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                      isSelected
                        ? "border-l-blue-600 bg-blue-50/45 dark:border-l-blue-500 dark:bg-blue-500/7"
                        : "border-l-transparent hover:bg-zinc-50/80 dark:hover:bg-zinc-800/35"
                    }`}
                  >
                    <td className={`${rowPy} whitespace-nowrap px-4 font-medium text-zinc-950 dark:text-white`}>
                      {pdu.name}
                    </td>
                    <td className={`${rowPy} whitespace-nowrap px-4 font-mono text-xs text-zinc-600 dark:text-zinc-300`}>
                      {pdu.fqdn ?? pdu.ip ?? "—"}
                    </td>
                    <td
                      className={`${rowPy} whitespace-nowrap px-4`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {pdu.macAddress ? (
                        <CopyMacButton
                          mac={formatMacDisplay(pdu.macAddress)}
                          className="-ml-1.5"
                        />
                      ) : (
                        <span className="text-zinc-400 dark:text-zinc-500">—</span>
                      )}
                    </td>
                    <td className={`${rowPy} whitespace-nowrap px-4`}>
                      <div className="flex flex-col">
                        <span className="font-medium text-zinc-900 dark:text-zinc-200">
                          {info.manufacturer} {info.modelLabel}
                        </span>
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          {pdu.matchedOutletsCount} accessible / {pdu.outletCount} outlets
                        </span>
                      </div>
                    </td>
                    <td className={`${rowPy} whitespace-nowrap px-4 text-zinc-600 dark:text-zinc-400`}>
                      {pdu.location || (
                        <span className="text-zinc-400 dark:text-zinc-500">—</span>
                      )}
                    </td>
                    <td className={`${rowPy} px-4`}>
                      {(pdu.tags ?? []).length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(pdu.tags ?? []).map((t) => (
                            <Badge key={t} variant="indigo">
                              {t}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <span className="text-zinc-400 dark:text-zinc-500">—</span>
                      )}
                    </td>
                    <td className={`${rowPy} whitespace-nowrap px-4`}>
                      <Badge variant={ROLE_BADGE[pdu.effectiveRole] ?? "neutral"}>
                        {pdu.effectiveRole}
                      </Badge>
                    </td>
                    <td className={`${rowPy} whitespace-nowrap px-4`}>
                      <Badge variant={onlineMeta.variant}>
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${onlineMeta.dotClass}`}
                          aria-hidden="true"
                        />
                        {onlineMeta.label}
                      </Badge>
                    </td>
                    <td
                      className={`${rowPy} whitespace-nowrap px-4 text-right`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Link
                        href={`/pdu/${pdu.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white"
                      >
                        {pdu.effectiveRole === "viewer" ? "View" : "Manage"}{" "}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
