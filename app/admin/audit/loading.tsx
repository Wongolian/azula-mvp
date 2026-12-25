export default function AuditLoading() {
  return (
    <div className="flex flex-col gap-5 animate-pulse" aria-busy="true" aria-label="Loading audit log">
      <div className="h-7 w-40 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-14 rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-zinc-900/60" />
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-zinc-900/50">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-4 border-b border-zinc-200/70 px-5 py-3.5 last:border-b-0 dark:border-zinc-800/60"
          >
            <div className="h-4 w-64 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-4 w-24 rounded bg-zinc-200 dark:bg-zinc-800" />
          </div>
        ))}
      </div>
    </div>
  );
}
