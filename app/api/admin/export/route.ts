import { and, asc, desc, eq, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auditLogs, db, outlets, pdus } from "@/db";
import { sanitizeAuditDetails, sanitizeAuditErrorMessage, writeAuditLog } from "@/lib/audit";
import { AuthzError, handleApiError, requireAdmin } from "@/lib/authz";
import { toCsv } from "@/lib/csv";
import { formatMacDisplay } from "@/lib/mac";
import {
  assertSameOrigin,
  escapeLikePattern,
  parseDateQueryParam,
  parseJsonBody,
} from "@/lib/security";
import { getSession } from "@/lib/session";
import { isSystemAuditAction } from "@/lib/ui-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_EXPORT_ROWS = 5000;

const exportSchema = z
  .object({
    dataset: z.enum(["outlets", "pdus", "audit"]),
    columns: z.array(z.string().min(1).max(60)).min(1).max(20),
    filters: z
      .object({
        tag: z.string().trim().max(60).optional(),
        status: z.enum(["ON", "OFF", "UNKNOWN"]).optional(),
        actor: z.string().trim().max(120).optional(),
        action: z.string().trim().max(120).optional(),
        from: z.string().trim().max(40).optional(),
        to: z.string().trim().max(40).optional(),
      })
      .optional(),
  })
  .strict();

const ALLOWED_COLUMNS: Record<"outlets" | "pdus" | "audit", readonly string[]> = {
  outlets: [
    "pduName",
    "pduHostname",
    "pduLocation",
    "pduModel",
    "pduTags",
    "outletNumber",
    "label",
    "connectedDeviceName",
    "connectedMac",
    "status",
    "statusUpdatedAt",
  ],
  pdus: [
    "name",
    "fqdn",
    "ip",
    "macAddress",
    "location",
    "model",
    "vendorOidProfile",
    "outletCount",
    "tags",
    "isOnline",
    "lastPolledAt",
  ],
  audit: [
    "createdAt",
    "actorEmail",
    "actorSub",
    "action",
    "pduName",
    "outletNumber",
    "success",
    "errorMessage",
    "details",
  ],
};

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const session = requireAdmin(await getSession());

    const json = await parseJsonBody(req);
    const parsed = exportSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { dataset, filters } = parsed.data;
    const allowed = ALLOWED_COLUMNS[dataset];
    const columns = Array.from(
      new Set(parsed.data.columns.filter((c) => allowed.includes(c)))
    );
    if (columns.length === 0) {
      return NextResponse.json(
        { error: "At least one valid column must be selected for export." },
        { status: 400 }
      );
    }

    let exportRows: Array<Record<string, unknown>> = [];
    let truncated = false;

    if (dataset === "outlets") {
      const conds: SQL[] = [];
      if (filters?.status) conds.push(eq(outlets.status, filters.status));
      if (filters?.tag?.trim()) {
        conds.push(sql`${filters.tag.trim()} = ANY(${pdus.tags})`);
      }

      const rows = await db
        .select({
          pduName: pdus.name,
          pduHostname: pdus.fqdn,
          pduLocation: pdus.location,
          pduModel: pdus.model,
          pduTags: pdus.tags,
          outletNumber: outlets.outletNumber,
          label: outlets.label,
          connectedDeviceName: outlets.connectedDeviceName,
          connectedMac: outlets.connectedMac,
          status: outlets.status,
          statusUpdatedAt: outlets.statusUpdatedAt,
        })
        .from(outlets)
        .innerJoin(pdus, eq(outlets.pduId, pdus.id))
        .where(conds.length > 0 ? and(...conds) : undefined)
        .orderBy(asc(pdus.name), asc(outlets.outletNumber))
        .limit(MAX_EXPORT_ROWS + 1);

      truncated = rows.length > MAX_EXPORT_ROWS;
      exportRows = rows.slice(0, MAX_EXPORT_ROWS).map((r) => ({
        ...r,
        connectedMac: formatMacDisplay(r.connectedMac),
      }));
    } else if (dataset === "pdus") {
      const conds: SQL[] = [];
      if (filters?.tag?.trim()) {
        conds.push(sql`${filters.tag.trim()} = ANY(${pdus.tags})`);
      }

      const rows = await db
        .select({
          name: pdus.name,
          fqdn: pdus.fqdn,
          ip: pdus.ip,
          macAddress: pdus.macAddress,
          location: pdus.location,
          model: pdus.model,
          vendorOidProfile: pdus.vendorOidProfile,
          outletCount: pdus.outletCount,
          tags: pdus.tags,
          isOnline: pdus.isOnline,
          lastPolledAt: pdus.lastPolledAt,
        })
        .from(pdus)
        .where(conds.length > 0 ? and(...conds) : undefined)
        .orderBy(asc(pdus.name))
        .limit(MAX_EXPORT_ROWS + 1);

      truncated = rows.length > MAX_EXPORT_ROWS;
      exportRows = rows.slice(0, MAX_EXPORT_ROWS).map((r) => ({
        ...r,
        macAddress: formatMacDisplay(r.macAddress),
      }));
    } else {
      const conds: SQL[] = [];
      if (filters?.actor?.trim()) {
        const safeActor = escapeLikePattern(filters.actor.trim());
        conds.push(
          or(
            ilike(auditLogs.actorEmail, `%${safeActor}%`),
            ilike(auditLogs.actorSub, `%${safeActor}%`)
          )!
        );
      }
      if (filters?.action?.trim()) {
        const actionFilter = filters.action.trim();
        if (!isSystemAuditAction(actionFilter)) {
          throw new AuthzError("Invalid audit action filter", 400);
        }
        conds.push(eq(auditLogs.action, actionFilter));
      }
      const fromDate = parseDateQueryParam(filters?.from, "from", false);
      const toDate = parseDateQueryParam(filters?.to, "to", true);
      if (fromDate) conds.push(gte(auditLogs.createdAt, fromDate));
      if (toDate) conds.push(lte(auditLogs.createdAt, toDate));

      const rows = await db
        .select({
          createdAt: auditLogs.createdAt,
          actorEmail: auditLogs.actorEmail,
          actorSub: auditLogs.actorSub,
          action: auditLogs.action,
          pduName: pdus.name,
          outletNumber: outlets.outletNumber,
          success: auditLogs.success,
          errorMessage: auditLogs.errorMessage,
          details: auditLogs.details,
        })
        .from(auditLogs)
        .leftJoin(pdus, eq(auditLogs.pduId, pdus.id))
        .leftJoin(outlets, eq(auditLogs.outletId, outlets.id))
        .where(conds.length > 0 ? and(...conds) : undefined)
        .orderBy(desc(auditLogs.createdAt))
        .limit(MAX_EXPORT_ROWS + 1);

      truncated = rows.length > MAX_EXPORT_ROWS;
      exportRows = rows.slice(0, MAX_EXPORT_ROWS).map((row) => ({
        ...row,
        errorMessage: sanitizeAuditErrorMessage(row.errorMessage),
        details: sanitizeAuditDetails(row.details),
      }));
    }

    const csv = toCsv(columns, exportRows);
    const stamp = new Date().toISOString().slice(0, 10);

    await writeAuditLog({
      actor: session,
      action: "ADMIN_CSV_EXPORT",
      success: true,
      details: {
        dataset,
        columns,
        filters: filters ?? {},
        rowCount: exportRows.length,
        truncated,
      },
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="azula-${dataset}-${stamp}.csv"`,
        "Cache-Control": "no-store",
        "X-Azula-Export-Truncated": truncated ? "true" : "false",
        "X-Azula-Export-Row-Count": String(exportRows.length),
        "X-Azula-Export-Limit": String(MAX_EXPORT_ROWS),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
