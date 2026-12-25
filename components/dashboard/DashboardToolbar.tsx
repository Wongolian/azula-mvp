"use client";

import type { RefObject } from "react";
import { LayoutList, Search, Server, SlidersHorizontal, X } from "lucide-react";
import type { DashboardView, StatusFilter } from "./types";

interface DashboardToolbarProps {
  view: DashboardView;
  onViewChange: (view: DashboardView) => void;
  query: string;
  onQueryChange: (q: string) => void;
  searchFocused: boolean;
  onSearchFocusChange: (focused: boolean) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  statusFilter: StatusFilter;
  onStatusFilterChange: (status: StatusFilter) => void;
  tagFilter: string;
  onTagFilterChange: (tag: string) => void;
  availableTags: string[];
  density: "comfortable" | "compact";
  onToggleDensity: () => void;
  isRefreshing: boolean;
}

export function DashboardToolbar({
  view,
  onViewChange,
  query,
  onQueryChange,
  searchFocused,
  onSearchFocusChange,
  searchInputRef,
  statusFilter,
  onStatusFilterChange,
  tagFilter,
  onTagFilterChange,
  availableTags,
  density,
  onToggleDensity,
  isRefreshing,
}: DashboardToolbarProps) {
  return (
    <div className="flex flex-col gap-3 border-b border-zinc-200 px-4 py-3 lg:flex-row lg:items-center lg:justify-between dark:border-zinc-800/80">
      <div className="flex flex-wrap items-center gap-3">
        <div
          role="tablist"
          aria-label="Dashboard view"
          className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-950"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === "outlets"}
            onClick={() => onViewChange("outlets")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              view === "outlets"
                ? "bg-blue-600 text-white shadow-2xs"
                : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
            }`}
          >
            <LayoutList className="h-3.5 w-3.5" aria-hidden="true" />
            Outlets
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "pdus"}
            onClick={() => onViewChange("pdus")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              view === "pdus"
                ? "bg-blue-600 text-white shadow-2xs"
                : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
            }`}
          >
            <Server className="h-3.5 w-3.5" aria-hidden="true" />
            PDUs
          </button>
        </div>

        <div className="relative min-w-0 flex-1 sm:w-80 sm:flex-none lg:w-96">
          <Search
            aria-hidden="true"
            className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors ${
              searchFocused
                ? "text-blue-600 dark:text-blue-400"
                : "text-zinc-400 dark:text-zinc-500"
            }`}
          />
          <input
            ref={searchInputRef}
            type="search"
            aria-label="Search outlets, devices, MAC addresses, PDUs, or tags"
            value={query}
            onFocus={() => onSearchFocusChange(true)}
            onBlur={() => onSearchFocusChange(false)}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search outlet, device, MAC, PDU, tag… ( / )"
            className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-9 pr-8 text-sm text-zinc-950 placeholder-zinc-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:bg-zinc-950"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => onQueryChange("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 transition-colors hover:text-zinc-900 dark:text-zinc-500 dark:hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {isRefreshing && (
          <span
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-600 dark:text-blue-400"
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-500" />
            Updating…
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {view === "outlets" && (
          <div
            role="group"
            aria-label="Filter by outlet status"
            className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-950"
          >
            {(["ALL", "ON", "OFF", "UNKNOWN"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={statusFilter === s}
                onClick={() => onStatusFilterChange(s)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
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
            onChange={(e) => onTagFilterChange(e.target.value)}
            className="h-8 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-700 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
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
          onClick={onToggleDensity}
          title="Toggle row density"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">
            {density === "compact" ? "Compact" : "Comfortable"}
          </span>
        </button>
      </div>
    </div>
  );
}
