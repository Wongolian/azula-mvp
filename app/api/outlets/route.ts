import { NextRequest, NextResponse } from "next/server";
import {
  AuthzError,
  getAccessibleOutletsPaginated,
  handleApiError,
  requireSession,
} from "@/lib/authz";
import { assertUuid, parseIntQueryParam } from "@/lib/security";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = requireSession(await getSession());
    const sp = req.nextUrl.searchParams;

    const q = sp.get("q") ?? undefined;
    const statusParam = sp.get("status");
    let status: "ON" | "OFF" | "UNKNOWN" | undefined;
    if (statusParam !== null && statusParam !== "" && statusParam !== "ALL") {
      if (statusParam === "ON" || statusParam === "OFF" || statusParam === "UNKNOWN") {
        status = statusParam;
      } else {
        throw new AuthzError("Invalid status filter parameter", 400);
      }
    }

    const sortKeyParam = sp.get("sortKey");
    let sortKey:
      | "label"
      | "pdu"
      | "mac"
      | "outlet"
      | "location"
      | "status"
      | "device" = "pdu";
    if (sortKeyParam) {
      if (
        sortKeyParam === "label" ||
        sortKeyParam === "pdu" ||
        sortKeyParam === "mac" ||
        sortKeyParam === "outlet" ||
        sortKeyParam === "location" ||
        sortKeyParam === "status" ||
        sortKeyParam === "device"
      ) {
        sortKey = sortKeyParam;
      } else {
        throw new AuthzError("Invalid sortKey parameter", 400);
      }
    }

    const sortDirParam = sp.get("sortDir");
    let sortDir: "asc" | "desc" = "asc";
    if (sortDirParam) {
      if (sortDirParam === "asc" || sortDirParam === "desc") {
        sortDir = sortDirParam;
      } else {
        throw new AuthzError("Invalid sortDir parameter", 400);
      }
    }

    const tag = sp.get("tag") ?? undefined;
    const pduIdParam = sp.get("pduId");
    const pduId = pduIdParam ? assertUuid(pduIdParam, "PDU") : undefined;
    const page = parseIntQueryParam(sp.get("page"), 1, 1, 10_000, "page");
    const pageSize = parseIntQueryParam(sp.get("pageSize"), 25, 10, 100, "pageSize");

    const result = await getAccessibleOutletsPaginated(session, {
      q,
      status,
      tag,
      pduId,
      sortKey,
      sortDir,
      page,
      pageSize,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
