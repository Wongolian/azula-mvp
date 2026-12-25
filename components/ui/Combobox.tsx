"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronsUpDown, Search, X } from "lucide-react";

export interface ComboboxOption {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  keywords?: string;
}

export interface ComboboxGroup {
  label: string;
  options: ComboboxOption[];
}

interface ComboboxProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  groups: ComboboxGroup[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
}

export function Combobox({
  id,
  value,
  onChange,
  groups,
  placeholder = "Select an option...",
  searchPlaceholder = "Search by manufacturer, model, or type...",
  emptyMessage = "No matching models found.",
}: ComboboxProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const selectedOption = useMemo(() => {
    for (const group of groups) {
      const match = group.options.find((opt) => opt.value === value);
      if (match) return { groupLabel: group.label, option: match };
    }
    return null;
  }, [groups, value]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;

    return groups
      .map((group) => ({
        label: group.label,
        options: group.options.filter((opt) => {
          const haystack = [
            group.label,
            opt.label,
            opt.sublabel ?? "",
            opt.badge ?? "",
            opt.keywords ?? "",
          ]
            .join(" ")
            .toLowerCase();
          return haystack.includes(q);
        }),
      }))
      .filter((g) => g.options.length > 0);
  }, [groups, query]);

  const flatOptions = useMemo(
    () => filteredGroups.flatMap((g) => g.options),
    [filteredGroups]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);

    const onMouseDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  function handleSelect(nextValue: string) {
    onChange(nextValue);
    setOpen(false);
    setQuery("");
  }

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatOptions.length === 0 ? 0 : (prev + 1) % flatOptions.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatOptions.length === 0
          ? 0
          : (prev - 1 + flatOptions.length) % flatOptions.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = flatOptions[activeIndex];
      if (target) {
        handleSelect(target.value);
      }
    }
  }

  const activeOption = flatOptions[activeIndex];

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={
          open && activeOption ? `${listboxId}-${activeOption.value}` : undefined
        }
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-left text-sm text-zinc-950 shadow-2xs transition hover:border-zinc-300 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-zinc-700/90 dark:bg-zinc-950 dark:text-white dark:hover:border-zinc-600"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {selectedOption ? (
            <>
              <span className="truncate font-medium">
                {selectedOption.groupLabel !== "New / Unknown Hardware"
                  ? `${selectedOption.groupLabel} · ${selectedOption.option.label}`
                  : selectedOption.option.label}
              </span>
              {selectedOption.option.badge && (
                <span className="shrink-0 rounded-md border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {selectedOption.option.badge}
                </span>
              )}
            </>
          ) : (
            <span className="truncate text-zinc-400 dark:text-zinc-500">
              {placeholder}
            </span>
          )}
        </div>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-zinc-400 dark:text-zinc-500" />
      </button>

      {open && (
        <div className="animate-rubber-in absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
          <div className="flex items-center gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
            <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder={searchPlaceholder}
              aria-label="Filter options"
              className="w-full bg-transparent text-xs text-zinc-950 placeholder-zinc-400 focus:outline-none dark:text-white dark:placeholder-zinc-500"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear filter"
                onClick={() => setQuery("")}
                className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div
            id={listboxId}
            role="listbox"
            className="max-h-64 overflow-y-auto p-1.5"
          >
            {filteredGroups.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                {emptyMessage}
              </div>
            ) : (
              filteredGroups.map((group) => (
                <div key={group.label} className="mb-1 last:mb-0">
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    {group.label}
                  </div>
                  {group.options.map((opt) => {
                    const isSelected = opt.value === value;
                    const isActive = activeOption?.value === opt.value;

                    return (
                      <button
                        key={opt.value}
                        id={`${listboxId}-${opt.value}`}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => handleSelect(opt.value)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                          isActive
                            ? "bg-blue-50 text-blue-950 dark:bg-blue-500/15 dark:text-white"
                            : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate font-medium">
                            {opt.label}
                          </span>
                          {opt.sublabel && (
                            <span className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                              {opt.sublabel}
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {opt.badge && (
                            <span className="rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                              {opt.badge}
                            </span>
                          )}
                          {isSelected && (
                            <Check className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
