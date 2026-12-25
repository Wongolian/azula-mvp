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
    <div className="relative flex min-h-[calc(100vh-3rem)] items-center justify-center py-10">
      <div className="absolute right-0 top-0">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-7 shadow-xl shadow-zinc-900/5 dark:border-zinc-800/90 dark:bg-zinc-900/80 dark:shadow-2xl dark:shadow-black/50 dark:backdrop-blur-md">
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-2xs">
                <Zap className="h-5 w-5" />
              </div>
              <div className="flex flex-col">
                <span className="text-base font-semibold tracking-tight text-zinc-950 dark:text-white">
                  Azula PDU
                </span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  SNMPv3 Power Control Plane
                </span>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                pocketId.configured
                  ? "border-emerald-500/25 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                  : "border-sky-500/25 bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  pocketId.configured ? "bg-emerald-500" : "bg-sky-500"
                }`}
              />
              {pocketId.configured ? "Pocket ID Live" : "SSO Setup Ready"}
            </span>
          </div>

          <div className="flex flex-col gap-2 border-t border-zinc-200 pt-5 dark:border-zinc-800/80">
            <h1 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
              Sign in to manage PDUs
            </h1>
            <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Authenticate with your Pocket ID passkey to view assigned racks,
              control outlets, and audit power events.
            </p>
          </div>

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
              className="group inline-flex h-11 w-full items-center justify-between rounded-xl bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition-all hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            >
              <span className="flex items-center gap-2.5">
                <Fingerprint className="h-4 w-4 text-blue-100" />
                <span>Sign in with Pocket ID</span>
              </span>
              <ArrowRight className="h-4 w-4 text-blue-100 transition-transform group-hover:translate-x-0.5" />
            </a>

            {mockAuthEnabled && (
              <Link
                href={mockLoginHref}
                className="group inline-flex h-11 w-full items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-4 text-sm font-medium text-zinc-800 transition-all hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400 dark:border-zinc-700/80 dark:bg-zinc-950/70 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-900 dark:hover:text-white"
              >
                <span className="flex items-center gap-2.5">
                  <Users className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  <span>Mock Login (3 Demo Users)</span>
                </span>
                <KeyRound className="h-4 w-4 text-zinc-400 transition-colors group-hover:text-zinc-600 dark:text-zinc-500 dark:group-hover:text-zinc-300" />
              </Link>
            )}
          </div>

          <div className="flex flex-col gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs text-zinc-600 dark:border-zinc-800/80 dark:bg-zinc-950/60 dark:text-zinc-400">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
                <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                OIDC Issuer
              </span>
              <span className="truncate font-mono text-[11px] text-zinc-800 dark:text-zinc-300">
                {pocketId.issuer}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300">
                <Lock className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500" />
                Callback Path
              </span>
              <span className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                /api/auth/pocket-id/callback
              </span>
            </div>
          </div>

          <p className="text-center text-[11px] text-zinc-500">
            Role-based outlet access and immutable audit logging enforced server-side.
          </p>
        </div>
      </div>
    </div>
  );
}
