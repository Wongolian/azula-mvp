import type { ReactNode } from "react";
import { Inbox } from "lucide-react";

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? "gap-2.5 px-4 py-8" : "gap-3 px-6 py-12"
      }`}
    >
      <div
        className={`flex items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 ${
          compact ? "h-9 w-9" : "h-11 w-11"
        }`}
      >
        {icon ?? <Inbox className={compact ? "h-4 w-4" : "h-5 w-5"} />}
      </div>
      <div className="flex max-w-sm flex-col gap-1">
        <p
          className={`font-semibold text-zinc-950 dark:text-white ${
            compact ? "text-xs" : "text-sm"
          }`}
        >
          {title}
        </p>
        <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          {description}
        </p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
