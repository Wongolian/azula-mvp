"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Search,
  X,
} from "lucide-react";
import type { AccessibleOutletRow, AccessiblePduSummary } from "@/lib/authz";
import { formatMacDisplay } from "@/lib/mac";
import { getModelDisplayInfo } from "@/lib/pdu-models";
import { getOutletStatusMeta, getPduOnlineMeta } from "@/lib/ui-helpers";
import { CopyMacButton } from "../ui/MotionPrimitives";
import { Badge } from "../ui/primitives";
import { ROLE_BADGE } from "./types";

interface PduInspectorProps {
  pdu: AccessiblePduSummary;
  onSelectOutlet: (outlet: AccessibleOutletRow) => void;
  onClose: () => void;
}

const PDU_INSPECTOR_PAGE_SIZE = 10;

export function PduInspector({
  pdu,
  onSelectOutlet,
  onClose,
}: PduInspectorProps) {
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AccessibleOutletRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    setFilter("");
    setPage(1);
    setItems([]);
    setTotal(0);
    setTotalPages(1);
    setFetchError(null);
  }, [pdu.id]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setFetchError(null);
      try {
        const sp = new URLSearchParams({
          pduId: pdu.id,
          page: String(page),
          pageSize: String(PDU_INSPECTOR_PAGE_SIZE),
        });
        if (filter.trim()) {
          sp.set("q", filter.trim());
        }
        const res = await fetch(`/api/outlets?${sp.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error("Unable to load outlets for this PDU.");
        }
        const data = await res.json();
        setItems(data.items ?? []);
        setTotal(Number(data.total ?? 0));
        setTotalPages(Math.max(Number(data.totalPages ?? 1), 1));
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setItems([]);
          setTotal(0);
          setTotalPages(1);
          setFetchError(
            err instanceof Error ? err.message : "Failed to load outlets."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, filter ? 180 : 0);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [pdu.id, page, filter]);

  const info = getModelDisplayInfo(pdu.model, pdu.vendorOidProfile);
  const onlineMeta = getPduOnlineMeta(pdu.isOnline);
  const startIdx = total === 0 ? 0 : (page - 1) * PDU_INSPECTOR_PAGE_SIZE + 1;
  const endIdx = Math.min(page * PDU_INSPECTOR_PAGE_SIZE, total);

  return (
    <aside
      aria-label={`PDU ${pdu.name} details`}
      className="animate-mask-reveal h-fit border-t border-zinc-200 bg-zinc-50/40 p-5 xl:sticky xl:top-16 xl:w-[400px] xl:shrink-0 xl:border-t-0 dark:border-zinc-800/80 dark:bg-zinc-950/35"
    >
      <div className="flex items-start justify-between gap-2 border-b border-zinc-200 pb-4 dark:border-zinc-800">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={onlineMeta.variant}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${onlineMeta.dotClass}`}
                aria-hidden="true"
              />
              {onlineMeta.label}
            </Badge>
            <Badge variant={ROLE_BADGE[pdu.effectiveRole] ?? "neutral"}>
              {pdu.effectiveRole}
            </Badge>
            <Badge variant="neutral" className="font-mono">
              {pdu.outletCount} outlets
            </Badge>
          </div>
          <h3 className="mt-2 truncate text-sm font-semibold text-zinc-950 dark:text-white">
            {pdu.name}
          </h3>
          <p className="mt-0.5 truncate text-xs text-zinc-600 dark:text-zinc-400">
            {info.manufacturer} {info.modelLabel}
            {pdu.location ? ` · ${pdu.location}` : ""}
          </p>
          <Link
            href={`/pdu/${pdu.id}`}
            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            Open Full PDU Page
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-zinc-800 dark:hover:text-white"
          aria-label="Close PDU inspector"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Hostname or IP
          </span>
          <span className="font-mono text-zinc-900 dark:text-zinc-200">
            {pdu.fqdn ?? pdu.ip ?? "—"}
          </span>
        </div>
        {pdu.macAddress && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              MAC address
            </span>
            <CopyMacButton mac={formatMacDisplay(pdu.macAddress)} />
          </div>
        )}
      </div>

      <div className="mt-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
            Outlets ({total})
          </p>
        </div>

        <div className="relative mb-3">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
          />
          <input
            type="search"
            aria-label="Filter PDU outlets"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Filter outlets by #, device, or MAC…"
            className="h-8 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-3 text-xs text-zinc-900 placeholder-zinc-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:border-blue-500 dark:focus:bg-zinc-950"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          {fetchError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-4 text-center text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {fetchError}
            </div>
          ) : loading && items.length === 0 ? (
            <div className="py-6 text-center text-xs text-zinc-500">
              Loading outlets…
            </div>
          ) : items.length === 0 ? (
            <div className="py-6 text-center text-xs text-zinc-500">
              No matching outlets found.
            </div>
          ) : (
              items.map((outlet) => {
                const statusMeta = getOutletStatusMeta(outlet.status);
                return (
              <button
                key={outlet.id}
                type="button"
                onClick={() => onSelectOutlet(outlet)}
                className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-left text-xs transition-colors hover:border-blue-300 hover:bg-blue-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-800 dark:bg-zinc-950/60 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/10"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      #{String(outlet.outletNumber).padStart(2, "0")}
                    </span>
                    <span className="truncate font-medium text-zinc-950 dark:text-white">
                      {outlet.label || `Outlet ${outlet.outletNumber}`}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                    {outlet.connectedDeviceName || "Unassigned"}
                    {outlet.connectedMac
                      ? ` · ${formatMacDisplay(outlet.connectedMac)}`
                      : ""}
                  </p>
                </div>
                <Badge variant={statusMeta.variant}>
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                    aria-hidden="true"
                  />
                  {statusMeta.label}
                </Badge>
              </button>
                );
              })
          )}
        </div>

        {totalPages > 1 && (
          <div className="mt-3 flex items-center justify-between border-t border-zinc-200 pt-2.5 text-[11px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            <span className="tabular-nums">
              {startIdx}–{endIdx} of {total}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous outlets page"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-700 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1.5 tabular-nums">
                {page}/{totalPages}
              </span>
              <button
                type="button"
                aria-label="Next outlets page"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-700 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
