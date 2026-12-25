import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Fingerprint,
  KeyRound,
  Lock,
  ShieldCheck,
  Users,
  Zap,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeProvider";
import { getPocketIdConfig, sanitizeCallbackUrl } from "@/lib/pocket-id";
import { getSession, isMockAuthEnabled } from "@/lib/session";

export const dynamic = "force-dynamic";

const ERROR_MESSAGES: Record<string, string> = {
  pocket_id_not_configured:
    "Pocket ID OIDC is not configured yet. Add POCKET_ID_ISSUER, POCKET_ID_CLIENT_ID, POCKET_ID_CLIENT_SECRET, and AUTH_SECRET to your environment, or use Mock Login below.",
  oidc_state_mismatch:
    "The Pocket ID sign-in session expired or failed state verification. Please try again.",
  oidc_exchange_failed:
    "Could not complete the Pocket ID token exchange. Verify your issuer URL, client secret, and redirect URI.",
  oidc_denied: "Sign-in was canceled or denied by Pocket ID.",
};

const DEMO_STRIP_OUTLETS = [
  { num: "01", on: true },
  { num: "02", on: true },
  { num: "03", on: true },
  { num: "04", on: false },
  { num: "05", on: true },
  { num: "06", on: true },
  { num: "07", on: true },
  { num: "08", on: false },
] as const;

export default async function LoginPage(context: {
  searchParams: Promise<{
    callbackUrl?: string | string[];
    error?: string | string[];
  }>;
}) {
  const [session, params, mockAuthEnabled] = await Promise.all([
    getSession(),
    context.searchParams,
    Promise.resolve(isMockAuthEnabled()),
  ]);

  const callbackUrl = sanitizeCallbackUrl(params.callbackUrl);

  if (session) {
    redirect(callbackUrl);
  }

  const pocketId = getPocketIdConfig();
  const errorKey = Array.isArray(params.error) ? params.error[0] : params.error;
  const errorMessage = errorKey ? ERROR_MESSAGES[errorKey] : null;

  const querySuffix =
    callbackUrl !== "/" ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : "";
  const pocketIdHref = `/api/auth/pocket-id/login${querySuffix}`;
  const mockLoginHref = `/sso/pocket-id${querySuffix}`;

  return (
    <div className="relative flex min-h-[calc(100vh-3rem)] items-center justify-center py-8">
      <div className="absolute right-0 top-0">
        <ThemeToggle />
      </div>

      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl shadow-zinc-900/5 lg:grid-cols-[1.08fr_1fr] dark:border-zinc-800/90 dark:bg-zinc-900/90 dark:shadow-2xl dark:shadow-black/50">
        {/* Left Brand Hardware Panel */}
        <div className="relative flex flex-col justify-between gap-8 bg-blue-950 p-8 text-white sm:p-10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-blue-600"
          />

          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                <Zap className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="flex flex-col">
                <span className="text-base font-semibold tracking-tight text-white">
                  Azula PDU
                </span>
                <span className="text-xs text-[#B5C3D0]">
                  Switched Rack Power Control Plane
                </span>
              </div>
            </div>

            <h1 className="max-w-sm text-2xl font-semibold leading-tight tracking-tight text-white sm:text-3xl">
              Switched rack power, under your control.
            </h1>

            {/* Minimal Decorative Hardware Breaker Strip */}
            <div
              aria-hidden="true"
              className="rounded-xl border border-[#1E2C52] bg-[#0A102B] p-3"
            >
              <div className="mb-2 flex items-center justify-between text-[11px] text-[#9BB0C7]">
                <span>Rack A1 · Switched PDU</span>
                <span className="tabular-nums text-emerald-400">6 / 8 energized</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                {DEMO_STRIP_OUTLETS.map((o) => (
                  <div
                    key={o.num}
                    className="flex items-center justify-between rounded-md border border-[#232D48] bg-blue-950 px-2 py-1.5 font-mono text-[10px] text-[#E0E7F1]"
                  >
                    <span>{o.num}</span>
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        o.on ? "bg-emerald-400" : "bg-rose-400"
                      }`}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 border-t border-[#1E2C52] pt-5 text-xs text-[#B5C3D0]">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-blue-200" aria-hidden="true" />
              <span>Outlet-level and PDU-wide role-based access grants</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Lock className="h-4 w-4 shrink-0 text-blue-200" aria-hidden="true" />
              <span>AES-256-GCM encrypted SNMPv2c and SNMPv3 credentials</span>
            </div>
          </div>
        </div>

        {/* Right Sign-In Panel */}
        <div className="flex flex-col justify-center gap-6 p-7 sm:p-10">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white">
              Sign in
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                pocketId.configured
                  ? "border-emerald-500/25 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                  : "border-blue-500/25 bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  pocketId.configured ? "bg-emerald-500" : "bg-blue-500"
                }`}
              />
              {pocketId.configured ? "Pocket ID Live" : "SSO Setup Ready"}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            Authenticate with your Pocket ID passkey to view assigned racks,
            control outlets, and audit power events.
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <a
              href={pocketIdHref}
              className="group inline-flex h-11 w-full items-center justify-between rounded-xl bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            >
              <span className="flex items-center gap-2.5">
                <Fingerprint className="h-4 w-4 text-blue-100" aria-hidden="true" />
                <span>Sign In with Pocket ID</span>
              </span>
              <ArrowRight className="h-4 w-4 text-blue-100 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </a>

            {mockAuthEnabled && (
              <Link
                href={mockLoginHref}
                className="group inline-flex h-11 w-full items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-4 text-sm font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400 dark:border-zinc-700/80 dark:bg-zinc-950/70 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-900 dark:hover:text-white"
              >
                <span className="flex items-center gap-2.5">
                  <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>Mock Login (3 Demo Users)</span>
                </span>
                <KeyRound className="h-4 w-4 text-zinc-400 transition-colors group-hover:text-zinc-600 dark:text-zinc-500 dark:group-hover:text-zinc-300" aria-hidden="true" />
              </Link>
            )}
          </div>

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            All power commands and credential updates are recorded in the audit trail.
          </p>
        </div>
      </div>
    </div>
  );
}
