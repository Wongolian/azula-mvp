import { isIP } from "node:net";
import type { NextRequest } from "next/server";
import { AuthzError } from "./authz";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

const rateLimitStore = new Map<string, number[]>();
const MAX_RATE_LIMIT_KEYS = 2000;

function resolveExpectedOrigin(req: NextRequest): string {
  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || req.headers.get("host")?.trim();
  if (!host) {
    return req.nextUrl.origin;
  }
  const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto || req.nextUrl.protocol.replace(/:$/, "") || "https";
  return `${proto}://${host}`;
}

/**
 * Enforces same-origin requests on state-changing HTTP methods (CSRF protection).
 */
export function assertSameOrigin(req: NextRequest): void {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    return;
  }

  const secFetchSite = req.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    throw new AuthzError("Cross-site request blocked", 403);
  }

  const expectedOrigin = resolveExpectedOrigin(req);
  const origin = req.headers.get("origin");
  if (origin) {
    if (origin !== expectedOrigin && origin !== req.nextUrl.origin) {
      throw new AuthzError("Cross-site request blocked", 403);
    }
    return;
  }

  const referer = req.headers.get("referer");
  if (referer) {
    try {
      const refererOrigin = new URL(referer).origin;
      if (refererOrigin !== expectedOrigin && refererOrigin !== req.nextUrl.origin) {
        throw new AuthzError("Cross-site request blocked", 403);
      }
    } catch (err) {
      if (err instanceof AuthzError) throw err;
      throw new AuthzError("Cross-site request blocked", 403);
    }
  }
}

/**
 * Validates that a route or query parameter is a well-formed UUID before DB lookup.
 */
export function assertUuid(value: string, label = "resource"): string {
  if (!UUID_REGEX.test(value)) {
    throw new AuthzError(`Invalid ${label} ID`, 400);
  }
  return value;
}

/**
 * Escapes LIKE/ILIKE wildcards (`%`, `_`, `\`) and clamps query length.
 */
export function escapeLikePattern(input: string, maxLen = 120): string {
  return input.trim().slice(0, maxLen).replace(/[\\%_]/g, "\\$&");
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8 unspecified
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase().split("%")[0];
  if (normalized === "::" || normalized === "::1") return true;
  if (normalized.startsWith("fe80:") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) {
    return true; // fe80::/10 link-local
  }
  if (normalized.startsWith("::ffff:")) {
    const mappedV4 = normalized.slice(7);
    if (isIP(mappedV4) === 4) {
      return isBlockedIpv4(mappedV4);
    }
  }
  return false;
}

/**
 * Rejects loopback, unspecified, and link-local/cloud-metadata targets for SNMP polling.
 */
export function assertSafeSnmpTarget(host: string): void {
  const trimmed = host.trim().toLowerCase();
  if (!trimmed) {
    throw new AuthzError("Target host is not permitted for SNMP polling", 400);
  }

  if (
    trimmed === "localhost" ||
    trimmed.endsWith(".localhost") ||
    trimmed === "metadata.google.internal" ||
    trimmed === "metadata"
  ) {
    throw new AuthzError("Target host is not permitted for SNMP polling", 400);
  }

  const ipType = isIP(trimmed);
  if (ipType === 4 && isBlockedIpv4(trimmed)) {
    throw new AuthzError("Target host is not permitted for SNMP polling", 400);
  }
  if (ipType === 6 && isBlockedIpv6(trimmed)) {
    throw new AuthzError("Target host is not permitted for SNMP polling", 400);
  }
}

/**
 * Sliding-window in-memory rate limiter with periodic pruning.
 */
export function enforceRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): void {
  const now = Date.now();
  const cutoff = now - windowMs;

  if (rateLimitStore.size > MAX_RATE_LIMIT_KEYS) {
    for (const [k, timestamps] of rateLimitStore.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        rateLimitStore.delete(k);
      } else {
        rateLimitStore.set(k, fresh);
      }
    }
  }

  const existing = rateLimitStore.get(key) ?? [];
  const recent = existing.filter((ts) => ts > cutoff);
  if (recent.length >= maxRequests) {
    rateLimitStore.set(key, recent);
    throw new AuthzError(
      "Too many requests. Please wait a moment and try again.",
      429
    );
  }

  recent.push(now);
  rateLimitStore.set(key, recent);
}

/**
 * Reads and parses a JSON request body while enforcing a maximum byte size
 * using streaming chunk reads so missing Content-Length cannot cause
 * unbounded buffering.
 */
export async function parseJsonBody(
  req: NextRequest | Request,
  maxBytes = 65_536
): Promise<unknown> {
  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new AuthzError("Request payload too large", 413);
    }
  }

  let rawText = "";
  if (req.body && typeof req.body.getReader === "function") {
    const reader = req.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: false });
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new AuthzError("Request payload too large", 413);
          }
          rawText += decoder.decode(value, { stream: true });
        }
      }
      rawText += decoder.decode();
    } catch (err) {
      if (err instanceof AuthzError) throw err;
      return null;
    }
  } else {
    try {
      rawText = await req.text();
    } catch {
      return null;
    }
    if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
      throw new AuthzError("Request payload too large", 413);
    }
  }

  if (!rawText.trim()) {
    return null;
  }

  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

/**
 * Strictly parses an integer query parameter within [min, max], throwing 400
 * on malformed or out-of-range values instead of silently coercing.
 */
export function parseIntQueryParam(
  raw: string | null,
  fallback: number,
  min: number,
  max: number,
  label: string
): number {
  if (raw === null || raw.trim() === "") {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new AuthzError(`Invalid ${label} parameter`, 400);
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new AuthzError(`Invalid ${label} parameter`, 400);
  }
  return parsed;
}

/**
 * Strictly parses a date/ISO timestamp query parameter, throwing 400 if malformed.
 */
export function parseDateQueryParam(
  raw: string | null | undefined,
  label: string,
  endOfDayIfDateOnly = false
): Date | undefined {
  if (!raw || raw.trim() === "") {
    return undefined;
  }
  const trimmed = raw.trim();
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new AuthzError(`Invalid ${label} date parameter`, 400);
  }
  if (endOfDayIfDateOnly && /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    parsed.setUTCHours(23, 59, 59, 999);
  }
  return parsed;
}

export function getClientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}
