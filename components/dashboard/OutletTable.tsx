"use client";

import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ExternalLink,
  Search,
} from "lucide-react";
import type { AccessibleOutletRow } from "@/lib/authz";
import { formatMacDisplay } from "@/lib/mac";
import {
  getOutletStatusMeta,
  isNestedInteractiveEvent,
} from "@/lib/ui-helpers";
import { OutletControlPopover } from "../OutletControlPopover";
import { EmptyState } from "../ui/EmptyState";
import { CopyMacButton } from "../ui/MotionPrimitives";
import { Badge, Button } from "../ui/primitives";
import type { SortDir, SortKey } from "./types";

interface OutletTableProps {
  outlets: AccessibleOutletRow[];
  selectedOutletId: string | null;
  selectedBulkIds: Set<string>;
  busyOutletId: string | null;
  density: "comfortable" | "compact";
  sortKey: SortKey;
  sortDir: SortDir;
  hasActiveFilters: boolean;
  onToggleSort: (key: SortKey) => void;
  onSelectOutlet: (outlet: AccessibleOutletRow) => void;
  onToggleBulkOne: (outlet: AccessibleOutletRow) => void;
  onToggleBulkAllVisible: () => void;
  onPowerAction: (
    outlet: AccessibleOutletRow,
    action: "ON" | "OFF" | "REBOOT",
  ) => Promise<void>;
  onEditMetadata: (outlet: AccessibleOutletRow) => void;
  onClearFilters: () => void;
}

function renderSortIcon(key: SortKey, sortKey: SortKey, sortDir: SortDir) {
  if (sortKey !== key) {
    return (
      <ArrowUpDown
        className="h-3 w-3 text-zinc-400 dark:text-zinc-500"
        aria-hidden="true"
      />
    );
  }
  return sortDir === "asc" ? (
    <ArrowUp
      className="h-3 w-3 text-blue-600 dark:text-blue-400"
      aria-hidden="true"
    />
  ) : (
    <ArrowDown
      className="h-3 w-3 text-blue-600 dark:text-blue-400"
      aria-hidden="true"
    />
  );
}

function getAriaSort(
  key: SortKey,
  sortKey: SortKey,
  sortDir: SortDir,
): "ascending" | "descending" | "none" {
  if (sortKey !== key) return "none";
  return sortDir === "asc" ? "ascending" : "descending";
}

export function OutletTable({
  outlets,
  selectedOutletId,
  selectedBulkIds,
  busyOutletId,
  density,
  sortKey,
  sortDir,
  hasActiveFilters,
  onToggleSort,
  onSelectOutlet,
  onToggleBulkOne,
  onToggleBulkAllVisible,
  onPowerAction,
  onEditMetadata,
  onClearFilters,
}: OutletTableProps) {
  const rowPy = density === "compact" ? "py-2" : "py-3";
  const controllableVisible = outlets.filter(
    (o) =>
      o.effectiveRole === "outlet_power" || o.effectiveRole === "pdu_power",
  );
  const hasAnyControllable = controllableVisible.length > 0;
  const allVisibleSelected =
    hasAnyControllable &&
    controllableVisible.every((o) => selectedBulkIds.has(o.id));

  return (
    <div className="min-w-0 flex-1">
      {/* Mobile Card List */}
      <div className="flex flex-col gap-2.5 p-3 md:hidden">
        {outlets.length === 0 ? (
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/50 dark:border-zinc-800/80 dark:bg-zinc-950/40">
            <EmptyState
              icon={<Search className="h-5 w-5" />}
              title="No outlets match your filters"
              description="Try clearing your search query or adjusting the status and tag filters."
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
          outlets.map((outlet) => {
            const isSelected = selectedOutletId === outlet.id;
            const statusMeta = getOutletStatusMeta(outlet.status);
            const canControl =
              outlet.effectiveRole === "outlet_power" ||
              outlet.effectiveRole === "pdu_power";
            return (
              <div
                key={outlet.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectOutlet(outlet)}
                onKeyDown={(e) => {
                  if (isNestedInteractiveEvent(e.target, e.currentTarget))
                    return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectOutlet(outlet);
                  }
                }}
                className={`rounded-xl border p-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${isSelected
                    ? "border-blue-500/50 bg-blue-50/70 dark:border-blue-500/40 dark:bg-blue-500/10"
                    : "border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-zinc-900/90"
                  }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {canControl && (
                      <input
                        type="checkbox"
                        aria-label={`Select outlet ${outlet.label || outlet.outletNumber
                          }`}
                        checked={selectedBulkIds.has(outlet.id)}
                        onChange={() => onToggleBulkOne(outlet)}
                        onClick={(e) => e.stopPropagation()}
                        className="h-4 w-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-900"
                      />
                    )}
                    <Badge variant="neutral" className="font-mono">
                      #{String(outlet.outletNumber).padStart(2, "0")}
                    </Badge>
                    <span className="truncate text-sm font-semibold text-zinc-950 dark:text-white">
                      {outlet.label || `Outlet ${outlet.outletNumber}`}
                    </span>
                  </div>
                  <Badge variant={statusMeta.variant}>
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                      aria-hidden="true"
                    />
                    {statusMeta.label}
                  </Badge>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                      {outlet.connectedDeviceName || "Unassigned Device"}
                    </p>
                    <div
                      className="mt-0.5 flex flex-wrap items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {outlet.connectedMac ? (
                        <CopyMacButton
                          mac={formatMacDisplay(outlet.connectedMac)}
                        />
                      ) : (
                        <span>No MAC</span>
                      )}
                      <span>·</span>
                      <Link
                        href={`/pdu/${outlet.pduId}`}
                        className="text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {outlet.pduName}
                      </Link>
                      {outlet.pduLocation ? (
                        <>
                          <span>·</span>
                          <span>{outlet.pduLocation}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  {canControl ? (
                    <div onClick={(e) => e.stopPropagation()}>
                      <OutletControlPopover
                        outlet={outlet}
                        busy={busyOutletId === outlet.id}
                        onPowerAction={(action) =>
                          onPowerAction(outlet, action)
                        }
                        onEditMetadata={() => onEditMetadata(outlet)}
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 z-10 border-b border-zinc-200 bg-zinc-50/95 text-xs font-medium text-zinc-500 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-950/90 dark:text-zinc-400">
            <tr>
              {hasAnyControllable ? (
                <th scope="col" className="w-10 py-3 pl-4 pr-1">
                  <input
                    type="checkbox"
                    aria-label="Select all controllable outlets on this page"
                    checked={allVisibleSelected}
                    onChange={onToggleBulkAllVisible}
                    className="h-4 w-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-900"
                  />
                </th>
              ) : null}
              <th
                scope="col"
                aria-sort={getAriaSort("label", sortKey, sortDir)}
                className="px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => onToggleSort("label")}
                  className="inline-flex items-center gap-1.5 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:text-white"
                >
                  Label {renderSortIcon("label", sortKey, sortDir)}
                </button>
              </th>
              <th
                scope="col"
                aria-sort={getAriaSort("pdu", sortKey, sortDir)}
                className="px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => onToggleSort("pdu")}
                  className="inline-flex items-center gap-1.5 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:text-white"
                >
                  PDU Name {renderSortIcon("pdu", sortKey, sortDir)}
                </button>
              </th>
              <th
                scope="col"
                aria-sort={getAriaSort("mac", sortKey, sortDir)}
                className="px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => onToggleSort("mac")}
                  className="inline-flex items-center gap-1.5 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:text-white"
                >
                  MAC {renderSortIcon("mac", sortKey, sortDir)}
                </button>
              </th>
              <th
                scope="col"
                aria-sort={getAriaSort("outlet", sortKey, sortDir)}
                className="px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => onToggleSort("outlet")}
                  className="inline-flex items-center gap-1.5 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:text-white"
                >
                  Outlet Number {renderSortIcon("outlet", sortKey, sortDir)}
                </button>
              </th>
              <th
                scope="col"
                aria-sort={getAriaSort("location", sortKey, sortDir)}
                className="px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => onToggleSort("location")}
                  className="inline-flex items-center gap-1.5 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:text-white"
                >
                  Location {renderSortIcon("location", sortKey, sortDir)}
                </button>
              </th>
              <th
                scope="col"
                aria-sort={getAriaSort("status", sortKey, sortDir)}
                className="px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => onToggleSort("status")}
                  className="inline-flex items-center gap-1.5 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:text-white"
                >
                  Status {renderSortIcon("status", sortKey, sortDir)}
                </button>
              </th>
              {hasAnyControllable ? (
                <th scope="col" className="px-4 py-3 text-right">
                  Actions
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/60">
            {outlets.length === 0 ? (
              <tr>
                <td colSpan={6 + (hasAnyControllable ? 2 : 0)}>
                  <EmptyState
                    icon={<Search className="h-5 w-5" />}
                    title="No outlets match your filters"
                    description="Try clearing your search query or adjusting the status and tag filters."
                    action={
                      hasActiveFilters ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={onClearFilters}
                        >
                          Clear Filters
                        </Button>
                      ) : undefined
                    }
                  />
                </td>
              </tr>
            ) : (
              outlets.map((outlet) => {
                const isSelected = selectedOutletId === outlet.id;
                const statusMeta = getOutletStatusMeta(outlet.status);
                const canControl =
                  outlet.effectiveRole === "outlet_power" ||
                  outlet.effectiveRole === "pdu_power";

                return (
                  <tr
                    key={outlet.id}
                    tabIndex={0}
                    onClick={() => onSelectOutlet(outlet)}
                    onKeyDown={(e) => {
                      if (isNestedInteractiveEvent(e.target, e.currentTarget))
                        return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectOutlet(outlet);
                      }
                    }}
                    className={`table-row-cv cursor-pointer border-l-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${isSelected
                        ? "border-l-blue-600 bg-blue-50/45 dark:border-l-blue-500 dark:bg-blue-500/7"
                        : "border-l-transparent hover:bg-zinc-50/80 dark:hover:bg-zinc-800/35"
                      }`}
                  >
                    {hasAnyControllable ? (
                      <td
                        className={`${rowPy} pl-4 pr-1`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canControl ? (
                          <input
                            type="checkbox"
                            aria-label={`Select outlet ${outlet.label || outlet.outletNumber
                              }`}
                            checked={selectedBulkIds.has(outlet.id)}
                            onChange={() => onToggleBulkOne(outlet)}
                            className="h-4 w-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-900"
                          />
                        ) : null}
                      </td>
                    ) : null}
                    <td
                      className={`${rowPy} px-4 font-medium text-zinc-950 dark:text-white`}
                    >
                      {outlet.label || `Outlet ${outlet.outletNumber}`}
                    </td>
                    <td className={`${rowPy} whitespace-nowrap px-4`}>
                      <Link
                        href={`/pdu/${outlet.pduId}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex w-fit items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {outlet.pduName}
                        <ExternalLink
                          className="h-3 w-3 opacity-60"
                          aria-hidden="true"
                        />
                      </Link>
                    </td>
                    <td
                      className={`${rowPy} whitespace-nowrap px-4`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {outlet.connectedMac ? (
                        <CopyMacButton
                          mac={formatMacDisplay(outlet.connectedMac)}
                          className="-ml-1.5"
                        />
                      ) : (
                        <span className="text-zinc-400 dark:text-zinc-500">
                          —
                        </span>
                      )}
                    </td>
                    <td className={`${rowPy} whitespace-nowrap px-4`}>
                      <Badge variant="neutral" className="font-mono">
                        #{String(outlet.outletNumber).padStart(2, "0")}
                      </Badge>
                    </td>
                    <td
                      className={`${rowPy} px-4 text-zinc-600 dark:text-zinc-400`}
                    >
                      {outlet.pduLocation || (
                        <span className="text-zinc-400 dark:text-zinc-500">
                          —
                        </span>
                      )}
                    </td>
                    <td className={`${rowPy} whitespace-nowrap px-4`}>
                      <Badge variant={statusMeta.variant}>
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                          aria-hidden="true"
                        />
                        {statusMeta.label}
                      </Badge>
                    </td>
                    {hasAnyControllable ? (
                      <td
                        className={`${rowPy} whitespace-nowrap px-4 text-right`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canControl ? (
                          <OutletControlPopover
                            outlet={outlet}
                            busy={busyOutletId === outlet.id}
                            onPowerAction={(action) =>
                              onPowerAction(outlet, action)
                            }
                            onEditMetadata={() => onEditMetadata(outlet)}
                          />
                        ) : null}
                      </td>
                    ) : null}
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
