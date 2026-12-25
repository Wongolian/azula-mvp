"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Cpu, LogOut, Menu, Shield, Terminal, X, Zap } from "lucide-react";
import type { SessionUser } from "@/lib/session";
import { ThemeToggle } from "./ThemeProvider";
import { useToast } from "./ui/ToastProvider";

interface NavbarProps {
  user: SessionUser | null;
  mockAuthEnabled: boolean;
  snmpMode: "mock" | "live";
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function Navbar({ user, mockAuthEnabled, snmpMode }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const [switching, setSwitching] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  async function switchAccount(accountKey: string) {
    if (!accountKey) return;
    setSwitching(true);
    try {
      const res = await fetch("/api/auth/mock-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountKey }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(
          "Unable to Switch Persona",
          err.error ?? `Request failed (${res.status}).`
        );
        return;
      }
      // Full navigation wipes all client-side React state, inspectors, and caches
      window.location.assign("/");
    } catch {
      toast.error(
        "Unable to Switch Persona",
        "Network error while contacting the mock login endpoint."
      );
    } finally {
      setSwitching(false);
    }
  }

  async function handleLogout() {
    setSwitching(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setSwitching(false);
    }
  }

  const currentMockKey =
    user?.userId === "mock-sub-admin"
      ? "admin"
      : user?.userId === "mock-sub-ops"
        ? "ops"
        : user?.userId === "mock-sub-dev"
          ? "dev"
          : "";

  if (pathname === "/login" || pathname.startsWith("/sso/")) {
    return null;
  }

  const navLinks = [
    {
      href: "/",
      label: "Power Control",
      active: pathname === "/" || pathname.startsWith("/pdu"),
      icon: Cpu,
      show: Boolean(user),
    },
    {
      href: "/admin",
      label: "Admin",
      active: pathname === "/admin",
      icon: Shield,
      show: Boolean(user?.isAdmin),
    },
    {
      href: "/admin/audit",
      label: "Audit Log",
      active: pathname.startsWith("/admin/audit"),
      icon: Terminal,
      show: Boolean(user?.isAdmin),
    },
  ].filter((item) => item.show);

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200/90 bg-white/90 backdrop-blur-md dark:border-zinc-800/90 dark:bg-[#070a14]/90">
      <div className="mx-auto flex h-16 w-full max-w-[2400px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
        <div className="flex items-center gap-5">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg text-base font-semibold tracking-tight text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-white"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-2xs ring-1 ring-inset ring-white/15">
              <Zap className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>
              Azula{" "}
              <span className="font-normal text-zinc-500 dark:text-zinc-400">
                PDU
              </span>
            </span>
          </Link>

          {user && (
            <>
              <span
                aria-hidden="true"
                className="hidden h-5 w-px bg-zinc-200 md:block dark:bg-zinc-800"
              />
              <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
                {navLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={item.active ? "page" : undefined}
                      className={`relative flex h-16 items-center px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                        item.active
                          ? "text-zinc-950 dark:text-white"
                          : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-zinc-100/80 dark:hover:bg-zinc-800/50">
                        <Icon
                          className={`h-4 w-4 ${
                            item.active
                              ? "text-blue-600 dark:text-blue-400"
                              : "text-zinc-400 dark:text-zinc-500"
                          }`}
                          aria-hidden="true"
                        />
                        {item.label}
                      </span>
                      {item.active && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-blue-600 dark:bg-blue-400"
                        />
                      )}
                    </Link>
                  );
                })}
              </nav>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <span
            title={
              snmpMode === "mock" || mockAuthEnabled
                ? `SNMP ${snmpMode.toUpperCase()} · Demo environment active`
                : `SNMP ${snmpMode.toUpperCase()}`
            }
            className={`hidden items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium sm:inline-flex ${
              snmpMode === "live"
                ? "border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                : "border-amber-500/30 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                snmpMode === "live" ? "bg-emerald-500" : "bg-amber-500"
              }`}
              aria-hidden="true"
            />
            <span>SNMP {snmpMode.toUpperCase()}</span>
            {(snmpMode === "mock" || mockAuthEnabled) && (
              <span className="border-l border-current/20 pl-2 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                Demo
              </span>
            )}
          </span>

          <ThemeToggle />

          {user && mockAuthEnabled && Boolean(currentMockKey) && (
            <select
              aria-label="Switch mock user"
              disabled={switching}
              value={currentMockKey}
              onChange={(e) => switchAccount(e.target.value)}
              className="hidden h-9 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-800 transition-colors hover:border-zinc-300 focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:block dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700"
            >
              <option value="admin">Admin</option>
              <option value="ops">NetOps Operator</option>
              <option value="dev">Individual User</option>
            </select>
          )}

          {user && (
            <div className="hidden items-center gap-2.5 border-l border-zinc-200 pl-3 sm:flex dark:border-zinc-800">
              <div
                title={`${user.name} (${user.email})`}
                className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-semibold ${
                  user.isAdmin
                    ? "border-blue-500/40 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-200"
                    : "border-zinc-200 bg-zinc-100 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                }`}
              >
                {getInitials(user.name)}
              </div>
              <div className="hidden text-left lg:block">
                <p className="text-xs font-semibold leading-none text-zinc-950 dark:text-zinc-100">
                  {user.name}
                </p>
                <p className="mt-1 text-[11px] leading-none text-zinc-500 dark:text-zinc-400">
                  {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={switching}
                aria-label="Sign out"
                title="Sign out"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-white"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {user && (
            <button
              type="button"
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((prev) => !prev)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition hover:bg-zinc-50 md:hidden dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Responsive Mobile Drawer */}
      {user && mobileOpen && (
        <div className="animate-mask-reveal border-t border-zinc-200 bg-white px-4 py-4 md:hidden dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-xs font-semibold text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                  {getInitials(user.name)}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-zinc-950 dark:text-white">
                    {user.name}
                  </p>
                  <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                    {user.email}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {(snmpMode === "mock" || mockAuthEnabled) && (
                  <span className="rounded-full border border-blue-500/30 bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
                    Demo
                  </span>
                )}
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                    snmpMode === "live"
                      ? "border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                      : "border-amber-500/30 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
                  }`}
                >
                  SNMP {snmpMode.toUpperCase()}
                </span>
              </div>
            </div>

            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {navLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      item.active
                        ? "bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white"
                        : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800/70 dark:hover:text-white"
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${item.active ? "text-blue-600 dark:text-blue-400" : ""}`} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            {mockAuthEnabled && Boolean(currentMockKey) && (
              <label className="flex flex-col gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                <span>Switch Mock Account</span>
                <select
                  aria-label="Switch mock user mobile"
                  disabled={switching}
                  value={currentMockKey}
                  onChange={(e) => switchAccount(e.target.value)}
                  className="h-10 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-900 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  <option value="admin">Admin</option>
                  <option value="ops">NetOps Operator</option>
                  <option value="dev">Individual User</option>
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={handleLogout}
              disabled={switching}
              className="flex h-10 items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
