import { NextRequest, NextResponse } from "next/server";
import {
  getAccessibleOutletsPaginated,
  handleApiError,
  requireSession,
} from "@/lib/authz";
import { assertUuid } from "@/lib/security";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = requireSession(await getSession());
    const sp = req.nextUrl.searchParams;

    const q = sp.get("q") ?? undefined;
    const statusParam = sp.get("status");
    const status =
      statusParam === "ON" || statusParam === "OFF" || statusParam === "UNKNOWN"
        ? statusParam
        : undefined;
    const tag = sp.get("tag") ?? undefined;
    const pduIdParam = sp.get("pduId");
    const pduId = pduIdParam ? assertUuid(pduIdParam, "PDU") : undefined;
    const page = Number(sp.get("page") ?? "1") || 1;
    const pageSize = Number(sp.get("pageSize") ?? "25") || 25;

    const result = await getAccessibleOutletsPaginated(session, {
      q,
      status,
      tag,
      pduId,
      page,
      pageSize,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
