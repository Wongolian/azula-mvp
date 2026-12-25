import { and, desc, eq, gte, ilike, lte, or } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { auditLogs, db, outlets, pdus } from "@/db";
import { handleApiError, requireAdmin } from "@/lib/authz";
import { escapeLikePattern } from "@/lib/security";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    requireAdmin(await getSession());

    const sp = req.nextUrl.searchParams;
    const actor = sp.get("actor")?.trim();
    const action = sp.get("action")?.trim();
    const from = sp.get("from")?.trim();
    const to = sp.get("to")?.trim();
    const limitParam = Number(sp.get("limit") ?? "100");
    const limit = Number.isFinite(limitParam)
      ? Math.min(Math.max(limitParam, 1), 250)
      : 100;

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
      const safeAction = escapeLikePattern(action);
      conditions.push(ilike(auditLogs.action, `%${safeAction}%`));
    }

    if (from) {
      const fromDate = new Date(from);
      if (!Number.isNaN(fromDate.getTime())) {
        conditions.push(gte(auditLogs.createdAt, fromDate));
      }
    }

    if (to) {
      const toDate = new Date(to);
      if (!Number.isNaN(toDate.getTime())) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
          toDate.setUTCHours(23, 59, 59, 999);
        }
        conditions.push(lte(auditLogs.createdAt, toDate));
      }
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

    return NextResponse.json({ logs: rows });
  } catch (err) {
    return handleApiError(err);
  }
}
