import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  discoverOidcEndpoints,
  encryptSessionPayload,
  generatePkcePair,
  getPocketIdConfig,
  OIDC_TX_COOKIE_NAME,
  sanitizeCallbackUrl,
  type OidcTxState,
} from "@/lib/pocket-id";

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

export async function GET(req: NextRequest) {
  const callbackUrl = sanitizeCallbackUrl(req.nextUrl.searchParams.get("callbackUrl"));
  const origin = resolveRequestOrigin(req);
  const config = getPocketIdConfig();

  if (!config.configured) {
    const errUrl = new URL("/login", origin);
    errUrl.searchParams.set("error", "pocket_id_not_configured");
    if (callbackUrl !== "/") errUrl.searchParams.set("callbackUrl", callbackUrl);
    return NextResponse.redirect(errUrl);
  }

  try {
    const endpoints = await discoverOidcEndpoints(config.issuer);
    const state = randomBytes(24).toString("base64url");
    const nonce = randomBytes(24).toString("base64url");
    const { codeVerifier, codeChallenge } = generatePkcePair();

    const txState: OidcTxState = {
      state,
      nonce,
      codeVerifier,
      callbackUrl,
      exp: Date.now() + 10 * 60_000,
    };

    const redirectUri = `${origin}/api/auth/pocket-id/callback`;
    const authUrl = new URL(endpoints.authorization_endpoint);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("client_id", config.clientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("scope", "openid profile email groups");
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("nonce", nonce);
    authUrl.searchParams.set("code_challenge", codeChallenge);
    authUrl.searchParams.set("code_challenge_method", "S256");

    const res = NextResponse.redirect(authUrl);
    res.cookies.set(OIDC_TX_COOKIE_NAME, encryptSessionPayload(txState), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    });

    return res;
  } catch (err) {
    console.error("[Pocket ID OIDC Login Error]", err);
    const errUrl = new URL("/login", origin);
    errUrl.searchParams.set("error", "oidc_exchange_failed");
    if (callbackUrl !== "/") errUrl.searchParams.set("callbackUrl", callbackUrl);
    return NextResponse.redirect(errUrl);
  }
}
