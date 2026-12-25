"use client";

import { useRef, type ComponentType, type KeyboardEvent, type ReactNode } from "react";

export interface TabItem<T extends string> {
  key: T;
  label: string;
  icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  count?: number;
  disabled?: boolean;
}

interface UnderlineTabsProps<T extends string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (key: T) => void;
  ariaLabel: string;
  idPrefix: string;
  className?: string;
}

export function UnderlineTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  idPrefix,
  className = "",
}: UnderlineTabsProps<T>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function moveFocusToIndex(nextIndex: number) {
    const target = items[nextIndex];
    if (!target || target.disabled) return;
    tabRefs.current[nextIndex]?.focus();
    onChange(target.key);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (items.length === 0) return;

    let step = 0;
    if (e.key === "ArrowRight") step = 1;
    else if (e.key === "ArrowLeft") step = -1;
    else if (e.key === "Home") {
      e.preventDefault();
      const firstEnabled = items.findIndex((item) => !item.disabled);
      if (firstEnabled !== -1) moveFocusToIndex(firstEnabled);
      return;
    } else if (e.key === "End") {
      e.preventDefault();
      for (let i = items.length - 1; i >= 0; i -= 1) {
        if (!items[i].disabled) {
          moveFocusToIndex(i);
          return;
        }
      }
      return;
    } else {
      return;
    }

    e.preventDefault();
    for (let offset = 1; offset <= items.length; offset += 1) {
      const candidate = (index + step * offset + items.length) % items.length;
      if (!items[candidate]?.disabled) {
        moveFocusToIndex(candidate);
        return;
      }
    }
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex items-center gap-6 overflow-x-auto border-b border-zinc-200 dark:border-zinc-800 ${className}`}
    >
      {items.map((item, index) => {
        const Icon = item.icon;
        const isActive = value === item.key;
        return (
          <button
            key={item.key}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${item.key}`}
            aria-selected={isActive}
            aria-controls={`${idPrefix}-panel-${item.key}`}
            disabled={item.disabled}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(item.key)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={`group relative -mb-px inline-flex shrink-0 items-center gap-2 rounded-t-md border-b-2 px-1 py-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-45 dark:focus-visible:ring-offset-zinc-950 ${
              isActive
                ? "border-blue-600 text-zinc-950 dark:border-blue-500 dark:text-white"
                : "border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
            }`}
          >
            {Icon && (
              <Icon
                aria-hidden={true}
                className={`h-4 w-4 transition-colors ${
                  isActive
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-zinc-400 group-hover:text-zinc-600 dark:text-zinc-500 dark:group-hover:text-zinc-300"
                }`}
              />
            )}
            <span>{item.label}</span>
            {typeof item.count === "number" && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                  isActive
                    ? "bg-blue-600/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                    : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                }`}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface TabPanelProps {
  idPrefix: string;
  tabKey: string;
  className?: string;
  children: ReactNode;
}

export function TabPanel({
  idPrefix,
  tabKey,
  className = "",
  children,
}: TabPanelProps) {
  return (
    <div
      role="tabpanel"
      id={`${idPrefix}-panel-${tabKey}`}
      aria-labelledby={`${idPrefix}-tab-${tabKey}`}
      className={className}
    >
      {children}
    </div>
  );
}
