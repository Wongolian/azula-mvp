import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/authz";
import { OIDC_SESSION_COOKIE_NAME } from "@/lib/pocket-id";
import { assertSameOrigin } from "@/lib/security";
import { MOCK_COOKIE_NAME } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
  } catch (err) {
    return handleApiError(err);
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.delete(OIDC_SESSION_COOKIE_NAME);
  res.cookies.delete(MOCK_COOKIE_NAME);
  return res;
}
