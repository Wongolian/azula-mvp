import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/authz";
import {
  assertSameOrigin,
  enforceRateLimit,
  getClientIp,
  parseJsonBody,
} from "@/lib/security";
import {
  isMockAuthEnabled,
  MOCK_ACCOUNTS,
  MOCK_COOKIE_NAME,
  type MockAccountDefinition,
} from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  accountKey: z.enum(["admin", "ops", "dev"]),
});

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    enforceRateLimit(`mock-login:${getClientIp(req)}`, 20, 60_000);

    if (!isMockAuthEnabled()) {
      return NextResponse.json(
        { error: "Mock authentication is disabled" },
        { status: 403 }
      );
    }

    const json = await parseJsonBody(req);
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid mock account key" },
        { status: 400 }
      );
    }

    const accountKey: MockAccountDefinition["key"] = parsed.data.accountKey;
    const res = NextResponse.json({
      ok: true,
      account: MOCK_ACCOUNTS[accountKey],
    });

    res.cookies.set(MOCK_COOKIE_NAME, accountKey, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
