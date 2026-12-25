import { NextRequest, NextResponse } from "next/server";
import {
  decryptSessionPayload,
  discoverOidcEndpoints,
  encryptSessionPayload,
  getPocketIdConfig,
  normalizeGroupsClaim,
  OIDC_SESSION_COOKIE_NAME,
  OIDC_TX_COOKIE_NAME,
  sanitizeCallbackUrl,
  type OidcSessionPayload,
  type OidcTxState,
} from "@/lib/pocket-id";
import { MOCK_COOKIE_NAME } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resolveRequestOrigin(req: NextRequest): string {
  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || req.headers.get("host")?.trim();
  if (!host) {
    return req.nextUrl.origin;
  }
  const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto || req.nextUrl.protocol.replace(/:$/, "") || "https";
  return `${proto}://${host}`;
}

function redirectWithError(
  origin: string,
  errorCode: string,
  callbackUrl = "/"
): NextResponse {
  const url = new URL("/login", origin);
  url.searchParams.set("error", errorCode);
  if (callbackUrl !== "/") {
    url.searchParams.set("callbackUrl", callbackUrl);
  }
  const res = NextResponse.redirect(url);
  res.cookies.delete(OIDC_TX_COOKIE_NAME);
  return res;
}

export async function GET(req: NextRequest) {
  const origin = resolveRequestOrigin(req);
  const config = getPocketIdConfig();

  if (!config.configured) {
    return redirectWithError(origin, "pocket_id_not_configured");
  }

  const oidcError = req.nextUrl.searchParams.get("error");
  if (oidcError) {
    return redirectWithError(origin, "oidc_denied");
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const txCookie = req.cookies.get(OIDC_TX_COOKIE_NAME)?.value;

  const tx = txCookie ? decryptSessionPayload<OidcTxState>(txCookie) : null;
  if (!code || !state || !tx || tx.exp < Date.now() || tx.state !== state) {
    return redirectWithError(origin, "oidc_state_mismatch");
  }

  const callbackUrl = sanitizeCallbackUrl(tx.callbackUrl);

  try {
    const endpoints = await discoverOidcEndpoints(config.issuer);
    const redirectUri = `${origin}/api/auth/pocket-id/callback`;

    const tokenBody = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code_verifier: tx.codeVerifier,
    });

    const tokenRes = await fetch(endpoints.token_endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: tokenBody.toString(),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });

    if (!tokenRes.ok) {
      throw new Error(`Token exchange failed with status ${tokenRes.status}`);
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new Error("Token response missing access_token");
    }

    const userInfoRes = await fetch(endpoints.userinfo_endpoint, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });

    if (!userInfoRes.ok) {
      throw new Error(`UserInfo request failed with status ${userInfoRes.status}`);
    }

    const claims = (await userInfoRes.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      preferred_username?: string;
      groups?: unknown;
    };

    if (!claims.sub) {
      throw new Error("UserInfo response missing subject (sub)");
    }

    const sessionPayload: OidcSessionPayload = {
      userId: claims.sub,
      email: claims.email?.trim() || `${claims.sub}@pocket-id`,
      name:
        claims.name?.trim() ||
        claims.preferred_username?.trim() ||
        claims.email?.trim() ||
        claims.sub,
      groups: normalizeGroupsClaim(claims.groups),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    };

    const res = NextResponse.redirect(new URL(callbackUrl, origin));
    res.cookies.delete(OIDC_TX_COOKIE_NAME);
    res.cookies.delete(MOCK_COOKIE_NAME);
    res.cookies.set(
      OIDC_SESSION_COOKIE_NAME,
      encryptSessionPayload(sessionPayload),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      }
    );

    return res;
  } catch (err) {
    console.error("[Pocket ID OIDC Callback Error]", err);
    return redirectWithError(origin, "oidc_exchange_failed", callbackUrl);
  }
}
