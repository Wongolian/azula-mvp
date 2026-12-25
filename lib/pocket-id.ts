import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

export const OIDC_SESSION_COOKIE_NAME = "azula_session";
export const OIDC_TX_COOKIE_NAME = "azula_oidc_tx";

export interface PocketIdConfig {
  configured: boolean;
  issuer: string;
  clientId: string;
  clientSecret: string;
  adminGroup: string;
}

export interface OidcDiscoveryEndpoints {
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint: string;
}

export interface OidcTxState {
  state: string;
  nonce: string;
  codeVerifier: string;
  callbackUrl: string;
  exp: number;
}

export interface OidcSessionPayload {
  userId: string;
  email: string;
  name: string;
  groups: string[];
  exp: number;
}

const discoveryCache = new Map<
  string,
  { endpoints: OidcDiscoveryEndpoints; expiresAt: number }
>();

/**
 * Returns Pocket ID (OIDC) configuration. Never pass `clientSecret` to client components.
 */
export function getPocketIdConfig(): PocketIdConfig {
  const issuer =
    (process.env.POCKET_ID_ISSUER ?? "").trim() || "https://id.azula.local";
  const clientId =
    (process.env.POCKET_ID_CLIENT_ID ?? "").trim() || "azula-pdu-mvp";
  const clientSecret = (process.env.POCKET_ID_CLIENT_SECRET ?? "").trim();
  const adminGroup =
    (process.env.POCKET_ID_ADMIN_GROUP ?? "").trim() || "azula-admins";

  const hasSessionSecret = Boolean(
    process.env.AUTH_SECRET?.trim() ||
      (process.env.NODE_ENV !== "production" && process.env.SNMP_MASTER_KEY?.trim())
  );

  const configured = Boolean(
    process.env.POCKET_ID_ISSUER?.trim() &&
      process.env.POCKET_ID_CLIENT_ID?.trim() &&
      clientSecret &&
      hasSessionSecret
  );

  return {
    configured,
    issuer,
    clientId,
    clientSecret,
    adminGroup,
  };
}

/**
 * Prevents open-redirect attacks on `callbackUrl` query parameters.
 * Allows only relative same-origin paths starting with `/` (not `//` or `/\`).
 */
export function sanitizeCallbackUrl(raw?: string | string[] | null): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return "/";

  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/";
  }

  return trimmed;
}

function getSessionSecretKey(secretOverride?: string): Buffer {
  const raw =
    secretOverride?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    (process.env.NODE_ENV !== "production"
      ? process.env.SNMP_MASTER_KEY?.trim()
      : undefined);

  if (!raw || raw.length < 16) {
    throw new Error(
      "AUTH_SECRET environment variable (min 16 chars) is required for Pocket ID sessions"
    );
  }

  return createHash("sha256").update(raw, "utf8").digest();
}

export function encryptSessionPayload<T>(payload: T, secretOverride?: string): string {
  const key = getSessionSecretKey(secretOverride);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    nonce.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptSessionPayload<T>(
  token: string,
  secretOverride?: string
): T | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [nonceB64, tagB64, dataB64] = parts;
    const key = getSessionSecretKey(secretOverride);
    const nonce = Buffer.from(nonceB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const ciphertext = Buffer.from(dataB64, "base64url");

    const decipher = createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier, "ascii")
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}

export async function discoverOidcEndpoints(
  issuer: string
): Promise<OidcDiscoveryEndpoints> {
  const normalizedIssuer = issuer.replace(/\/+$/, "");
  const cached = discoveryCache.get(normalizedIssuer);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.endpoints;
  }

  const res = await fetch(`${normalizedIssuer}/.well-known/openid-configuration`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`OIDC discovery failed with status ${res.status}`);
  }

  const data = (await res.json()) as Partial<OidcDiscoveryEndpoints>;
  if (
    !data.authorization_endpoint ||
    !data.token_endpoint ||
    !data.userinfo_endpoint
  ) {
    throw new Error("OIDC discovery response is missing required endpoints");
  }

  const endpoints: OidcDiscoveryEndpoints = {
    authorization_endpoint: data.authorization_endpoint,
    token_endpoint: data.token_endpoint,
    userinfo_endpoint: data.userinfo_endpoint,
  };

  discoveryCache.set(normalizedIssuer, {
    endpoints,
    expiresAt: Date.now() + 10 * 60_000,
  });

  return endpoints;
}

export function normalizeGroupsClaim(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is string => typeof item === "string")
      .map((g) => g.trim())
      .filter(Boolean);
  }

  if (typeof raw === "string") {
    return raw
      .split(/[,\s]+/)
      .map((g) => g.trim())
      .filter(Boolean);
  }

  return [];
}
