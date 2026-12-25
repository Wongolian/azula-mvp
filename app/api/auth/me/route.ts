import { NextResponse } from "next/server";
import { getSession, isMockAuthEnabled } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSession();
  return NextResponse.json({
    user,
    mockAuthEnabled: isMockAuthEnabled(),
  });
}
