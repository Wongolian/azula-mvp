"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Zap } from "lucide-react";
import type { SessionUser } from "@/lib/session";

interface FooterProps {
  user: SessionUser | null;
  mockAuthEnabled: boolean;
  snmpMode: "mock" | "live";
}

export function Footer({ user, mockAuthEnabled, snmpMode }: FooterProps) {
  const pathname = usePathname();

  if (pathname === "/login" || pathname.startsWith("/sso/")) {
    return null;
  }

  return (
    <footer className="mt-auto border-t border-zinc-200/80 bg-white/60 dark:border-zinc-800/80 dark:bg-[#070a14]/70">
      <div className="mx-auto flex w-full max-w-[2400px] flex-col gap-3 px-4 py-4 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10 dark:text-zinc-400">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-5 w-5 items-center justify-center rounded bg-blue-600/15 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400"
          >
            <Zap className="h-3 w-3" />
          </span>
          <span className="font-medium text-zinc-700 dark:text-zinc-300">
            Azula PDU
          </span>
          <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
            |
          </span>
          <span>Rack Power Control</span>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {user && (
            <nav aria-label="Footer" className="flex items-center gap-4">
              <Link
                href="/"
                className="transition-colors hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:text-white"
              >
                Power Control
              </Link>
              {user.isAdmin && (
                <>
                  <Link
                    href="/admin"
                    className="transition-colors hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:text-white"
                  >
                    Admin
                  </Link>
                  <Link
                    href="/admin/audit"
                    className="transition-colors hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:text-white"
                  >
                    Audit Log
                  </Link>
                </>
              )}
            </nav>
          )}

          <div className="hidden items-center gap-3 border-l border-zinc-200 pl-4 lg:flex dark:border-zinc-800">
            <span className="inline-flex items-center gap-1.5">
              <kbd className="rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                /
              </kbd>
              <span>Search</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                Esc
              </kbd>
              <span>Close</span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                snmpMode === "live" ? "bg-emerald-500" : "bg-amber-500"
              }`}
              aria-hidden="true"
            />
            <span>{snmpMode === "live" ? "SNMP Live" : "SNMP Mock"}</span>
            {(snmpMode === "mock" || mockAuthEnabled) && (
              <span className="text-blue-600 dark:text-blue-400">· Demo Mode</span>
            )}
          </span>
          <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
            |
          </span>
          <span className="font-mono text-[11px]">MVP v0.1</span>
        </div>
      </div>
    </footer>
  );
}
