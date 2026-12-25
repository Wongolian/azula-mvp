"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Lock,
  Shield,
  Terminal,
  UserCheck,
} from "lucide-react";
import { ThemeToggle } from "./ThemeProvider";

export interface MockSsoPersona {
  key: "admin" | "ops" | "dev";
  userId: string;
  email: string;
  name: string;
  isAdmin: boolean;
  externalGroupIds: string[];
  description: string;
}

interface PocketIdMockClientProps {
  issuer: string;
  clientId: string;
  callbackUrl: string;
  mockAuthEnabled: boolean;
  personas: MockSsoPersona[];
}

export function PocketIdMockClient({
  issuer,
  clientId,
  callbackUrl,
  mockAuthEnabled,
  personas,
}: PocketIdMockClientProps) {
  const router = useRouter();
  const [selectedKey, setSelectedKey] = useState<"admin" | "ops" | "dev">(
    personas[0]?.key ?? "admin"
  );
  const [stage, setStage] = useState<"idle" | "verifying" | "issuing">("idle");
  const [error, setError] = useState<string | null>(null);

  const selectedPersona =
    personas.find((persona) => persona.key === selectedKey) ?? personas[0];

  async function handleAuthorize() {
    if (!selectedPersona || stage !== "idle") return;
    setError(null);
    setStage("verifying");

    try {
      await new Promise((resolve) => setTimeout(resolve, 420));
      setStage("issuing");

      const res = await fetch("/api/auth/mock-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountKey: selectedPersona.key }),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Pocket ID mock sign-in failed.");
        setStage("idle");
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 260));
      router.push(callbackUrl);
      router.refresh();
    } catch {
      setError("Network error while contacting the mock OIDC endpoint.");
      setStage("idle");
    }
  }

  return (
    <div className="relative flex min-h-[calc(100vh-3rem)] items-center justify-center py-8">
      <div className="absolute right-0 top-0">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-2xl rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl shadow-zinc-900/5 dark:border-zinc-800 dark:bg-zinc-900/80 dark:shadow-2xl dark:shadow-black/60 dark:backdrop-blur-md sm:p-8">
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-5 dark:border-zinc-800/80">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-inset ring-sky-500/30 dark:bg-sky-500/15 dark:text-sky-400">
                <Fingerprint className="h-5 w-5" />
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold tracking-tight text-zinc-950 dark:text-white">
                    Pocket ID
                  </span>
                  <span className="rounded-md border border-sky-500/30 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
                    Mock OIDC
                  </span>
                </div>
                <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  {issuer}
                </span>
              </div>
            </div>

            <Link
              href={
                callbackUrl !== "/"
                  ? `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`
                  : "/login"
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Azula
            </Link>
          </div>

          <div className="flex flex-col gap-2">
            <h1 className="text-lg font-semibold text-zinc-950 dark:text-white">
              Authorize{" "}
              <span className="text-blue-600 dark:text-blue-400">Azula PDU</span>
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Select a seeded directory persona below to simulate a Pocket ID
              Passkey + OIDC token exchange for your manager demo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs dark:border-zinc-800/80 dark:bg-zinc-950/60">
            <span className="flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
              <Lock className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500" />
              Client:
              <code className="font-mono text-zinc-800 dark:text-zinc-200">
                {clientId}
              </code>
            </span>
            <span className="text-zinc-300 dark:text-zinc-700">|</span>
            <span className="text-zinc-500 dark:text-zinc-400">
              Scopes:{" "}
              <code className="font-mono text-zinc-800 dark:text-zinc-200">
                openid profile email groups
              </code>
            </span>
            <span className="text-zinc-300 dark:text-zinc-700">|</span>
            <span className="text-zinc-500 dark:text-zinc-400">
              Redirect:{" "}
              <code className="font-mono text-zinc-800 dark:text-zinc-200">
                {callbackUrl}
              </code>
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {!mockAuthEnabled ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                Mock SSO is disabled (<code className="font-mono">ENABLE_MOCK_AUTH=false</code>).
                Enable it in <code className="font-mono">.env.local</code> to use the demo
                persona selector.
              </span>
            </div>
          ) : (
            <div
              className="flex flex-col gap-3"
              role="radiogroup"
              aria-label="Pocket ID personas"
            >
              {personas.map((persona) => {
                const isSelected = persona.key === selectedKey;
                return (
                  <button
                    key={persona.key}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={stage !== "idle"}
                    onClick={() => setSelectedKey(persona.key)}
                    className={`flex w-full flex-col gap-2.5 rounded-xl border p-4 text-left transition-all ${
                      isSelected
                        ? "border-blue-500/70 bg-blue-50/70 ring-1 ring-blue-500/25 dark:bg-blue-500/10 dark:ring-blue-500/30"
                        : "border-zinc-200 bg-zinc-50/70 hover:border-zinc-300 hover:bg-zinc-100/70 dark:border-zinc-800 dark:bg-zinc-950/50 dark:hover:border-zinc-700 dark:hover:bg-zinc-900/80"
                    } disabled:cursor-not-allowed disabled:opacity-70`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <UserCheck
                          className={`h-4 w-4 ${
                            isSelected
                              ? "text-blue-600 dark:text-blue-400"
                              : "text-zinc-400 dark:text-zinc-500"
                          }`}
                        />
                        <span className="text-sm font-semibold text-zinc-950 dark:text-white">
                          {persona.name}
                        </span>
                        <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                          {persona.email}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {persona.isAdmin ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-blue-500/30 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                            <Shield className="h-3 w-3" />
                            Admin
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300">
                            <Terminal className="h-3 w-3" />
                            Standard User
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      {persona.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                      <span className="font-mono">sub: {persona.userId}</span>
                      <span>•</span>
                      <span className="font-mono">
                        groups:{" "}
                        {persona.externalGroupIds.length > 0
                          ? persona.externalGroupIds.join(", ")
                          : "none (direct grants only)"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-zinc-200 pt-5 dark:border-zinc-800/80 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
              {stage === "idle" && (
                <>
                  <KeyRound className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Passkey assertion ready</span>
                </>
              )}
              {stage === "verifying" && (
                <>
                  <Fingerprint className="h-3.5 w-3.5 animate-pulse text-sky-600 dark:text-sky-400" />
                  <span className="text-sky-700 dark:text-sky-300">
                    Verifying passkey assertion with Pocket ID...
                  </span>
                </>
              )}
              {stage === "issuing" && (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-700 dark:text-emerald-300">
                    Issuing OIDC ID token &amp; establishing session...
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              disabled={!mockAuthEnabled || stage !== "idle"}
              onClick={handleAuthorize}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-medium text-white shadow-sm transition-all hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Fingerprint className="h-4 w-4" />
              <span>
                {stage === "idle"
                  ? `Continue as ${selectedPersona?.name ?? "User"}`
                  : stage === "verifying"
                    ? "Verifying Passkey..."
                    : "Signing In..."}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
