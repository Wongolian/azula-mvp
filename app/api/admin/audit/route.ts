import { and, desc, eq, ilike, gte, lte, or } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { auditLogs, db, outlets, pdus } from "@/db";
import { sanitizeAuditDetails, sanitizeAuditErrorMessage } from "@/lib/audit";
import { AuthzError, handleApiError, requireAdmin } from "@/lib/authz";
import {
  escapeLikePattern,
  parseDateQueryParam,
  parseIntQueryParam,
} from "@/lib/security";
import { getSession } from "@/lib/session";
import { isSystemAuditAction } from "@/lib/ui-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    requireAdmin(await getSession());

    const sp = req.nextUrl.searchParams;
    const actor = sp.get("actor")?.trim();
    const action = sp.get("action")?.trim();
    const fromDate = parseDateQueryParam(sp.get("from"), "from", false);
    const toDate = parseDateQueryParam(sp.get("to"), "to", true);
    const limit = parseIntQueryParam(sp.get("limit"), 100, 1, 250, "limit");

    const conditions = [];

    if (actor) {
      const safeActor = escapeLikePattern(actor);
      conditions.push(
        or(
          ilike(auditLogs.actorEmail, `%${safeActor}%`),
          ilike(auditLogs.actorSub, `%${safeActor}%`)
        )
      );
    }

    if (action) {
      if (!isSystemAuditAction(action)) {
        throw new AuthzError("Invalid audit action filter", 400);
      }
      conditions.push(eq(auditLogs.action, action));
    }

    if (fromDate) {
      conditions.push(gte(auditLogs.createdAt, fromDate));
    }

    if (toDate) {
      conditions.push(lte(auditLogs.createdAt, toDate));
    }

    const rows = await db
      .select({
        id: auditLogs.id,
        actorSub: auditLogs.actorSub,
        actorEmail: auditLogs.actorEmail,
        pduId: auditLogs.pduId,
        pduName: pdus.name,
        outletId: auditLogs.outletId,
        outletNumber: outlets.outletNumber,
        action: auditLogs.action,
        success: auditLogs.success,
        details: auditLogs.details,
        errorMessage: auditLogs.errorMessage,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(pdus, eq(auditLogs.pduId, pdus.id))
      .leftJoin(outlets, eq(auditLogs.outletId, outlets.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);

    const sanitizedLogs = rows.map((row) => ({
      ...row,
      details: sanitizeAuditDetails(row.details),
      errorMessage: sanitizeAuditErrorMessage(row.errorMessage),
    }));

    return NextResponse.json({ logs: sanitizedLogs });
  } catch (err) {
    return handleApiError(err);
  }
}
