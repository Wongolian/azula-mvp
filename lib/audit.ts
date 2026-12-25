import { auditLogs, db } from "@/db";
import type { SessionUser } from "./session";

export interface AuditLogInput {
  actor: Pick<SessionUser, "userId" | "email">;
  pduId?: string | null;
  outletId?: string | null;
  action: string;
  success: boolean;
  details?: Record<string, unknown> | null;
  errorMessage?: string | null;
}

const SENSITIVE_KEY_RE =
  /(password|passphrase|secret|token|community|ciphertext|credential|privatekey|apikey|authorization|cookie|session|authkey|privkey|masterkey|connectionstring|database_url|databaseurl|bearer)/i;

function scrubSensitiveString(input: string, maxLen: number): string {
  const scrubbed = input
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[REDACTED]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
    .replace(
      /\b(password|passphrase|secret|token|community|api_?key)\s*[:=]\s*[^\s,;]+/gi,
      "$1=[REDACTED]"
    );
  return scrubbed.length > maxLen ? `${scrubbed.slice(0, maxLen)}…` : scrubbed;
}

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth > 6) return "[Truncated]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return scrubSensitiveString(value, 500);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) continue;
      out[k] = sanitizeValue(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

export function sanitizeAuditDetails(
  details: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return null;
  }
  const sanitized = sanitizeValue(details, 0) as Record<string, unknown>;
  return Object.keys(sanitized).length > 0 ? sanitized : null;
}

export function sanitizeAuditErrorMessage(
  message: string | null | undefined
): string | null {
  if (!message) return null;
  const trimmed = message.trim();
  if (!trimmed) return null;
  return scrubSensitiveString(trimmed, 400);
}

export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  await db.insert(auditLogs).values({
    actorSub: input.actor.userId,
    actorEmail: input.actor.email,
    pduId: input.pduId ?? null,
    outletId: input.outletId ?? null,
    action: input.action,
    success: input.success,
    details: sanitizeAuditDetails(input.details),
    errorMessage: sanitizeAuditErrorMessage(input.errorMessage),
  });
}
