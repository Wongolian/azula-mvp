import { eq, inArray } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db, outlets, pdus, snmpCredentials } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import {
  handleApiError,
  requireSession,
  resolveUserGrantScope,
} from "@/lib/authz";
import {
  buildBulkDeniedResult,
  evaluateOutletBulkAccess,
  summarizeBulkResults,
  type BulkOutletResultItem,
} from "@/lib/bulk-power";
import {
  assertSameOrigin,
  enforceRateLimit,
  parseJsonBody,
} from "@/lib/security";
import { getSession } from "@/lib/session";
import { getSnmpMode, isTestSimulatedPdu, snmpService } from "@/lib/snmp";
import { outletPowerActionSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bulkPowerSchema = z
  .object({
    outletIds: z.array(z.string().uuid()).min(1).max(50),
    action: outletPowerActionSchema,
  })
  .strict();

export type BulkOutletResult = BulkOutletResultItem;

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => next()));
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const session = requireSession(await getSession());
    enforceRateLimit(`bulk-power:${session.userId}`, 10, 60_000);

    const json = await parseJsonBody(req);
    const parsed = bulkPowerSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const uniqueIds = Array.from(new Set(parsed.data.outletIds));
    const action = parsed.data.action;
    const auditAction = `OUTLET_${action}`;

    // Batch-load outlets and user grant scope first
    const [outletRows, scope] = await Promise.all([
      db.select().from(outlets).where(inArray(outlets.id, uniqueIds)),
      resolveUserGrantScope(session),
    ]);

    const outletById = new Map(outletRows.map((o) => [o.id, o]));

    // Determine authorization per outlet BEFORE querying parent PDUs/credentials
    const authorizedOutletIds = new Set<string>();
    const viewablePduIds = new Set<string>();
    const authorizedPduIds = new Set<string>();

    for (const outlet of outletRows) {
      const access = evaluateOutletBulkAccess(scope, outlet.pduId, outlet.id);
      if (access.canView) {
        viewablePduIds.add(outlet.pduId);
      }
      if (access.allowed) {
        authorizedOutletIds.add(outlet.id);
        authorizedPduIds.add(outlet.pduId);
      }
    }

    const pduIdList = Array.from(viewablePduIds);
    const pduRows =
      pduIdList.length > 0
        ? await db.select().from(pdus).where(inArray(pdus.id, pduIdList))
        : [];
    const pduById = new Map(pduRows.map((p) => [p.id, p]));

    // Fetch SNMP credentials ONLY for PDUs with at least one authorized outlet
    const authorizedCredIds = Array.from(
      new Set(
        pduRows
          .filter((p) => authorizedPduIds.has(p.id))
          .map((p) => p.credentialId)
      )
    );
    const credRows =
      authorizedCredIds.length > 0
        ? await db
            .select()
            .from(snmpCredentials)
            .where(inArray(snmpCredentials.id, authorizedCredIds))
        : [];
    const credById = new Map(credRows.map((c) => [c.id, c]));

    const results: BulkOutletResult[] = new Array(uniqueIds.length);
    const globalSnmpMode = getSnmpMode();
    const authorizedPdus = pduRows.filter((p) => authorizedPduIds.has(p.id));
    const allSimulated =
      globalSnmpMode === "mock" ||
      authorizedPdus.every((p) => isTestSimulatedPdu(p));

    // Bounded concurrency for simulated runs; sequential for live physical SNMP
    const concurrency = allSimulated ? 6 : 1;

    await runWithConcurrency(uniqueIds, concurrency, async (outletId, idx) => {
      const outlet = outletById.get(outletId);
      if (!outlet) {
        results[idx] = buildBulkDeniedResult(outletId, false);
        return;
      }

      const access = evaluateOutletBulkAccess(scope, outlet.pduId, outlet.id);
      const pdu = access.canView ? pduById.get(outlet.pduId) : undefined;

      if (!access.allowed) {
        results[idx] = buildBulkDeniedResult(
          outletId,
          access.canView,
          outlet,
          pdu?.name
        );
        return;
      }

      if (!pdu) {
        results[idx] = buildBulkDeniedResult(outletId, false);
        return;
      }

      const credential = credById.get(pdu.credentialId);
      if (!credential) {
        results[idx] = {
          outletId: outlet.id,
          outletNumber: outlet.outletNumber,
          label: outlet.label,
          pduName: pdu.name,
          ok: false,
          error: "SNMP credential profile not found for parent PDU.",
        };
        return;
      }

      try {
        const snmpRes = await snmpService.setOutletPower(
          pdu,
          credential,
          outlet.outletNumber,
          action
        );

        const nextStatus = snmpRes.resultingStatus ?? outlet.status;
        try {
          await db
            .update(outlets)
            .set({
              status: nextStatus,
              statusUpdatedAt: new Date(),
            })
            .where(eq(outlets.id, outlet.id));
        } catch {
          await writeAuditLog({
            actor: session,
            pduId: pdu.id,
            outletId: outlet.id,
            action: auditAction,
            success: false,
            details: { bulk: true, outletNumber: outlet.outletNumber },
            errorMessage: "Command succeeded but database status update failed.",
          });
          results[idx] = {
            outletId: outlet.id,
            outletNumber: outlet.outletNumber,
            label: outlet.label,
            pduName: pdu.name,
            ok: false,
            error: "Command sent, but failed to save updated outlet status.",
          };
          return;
        }

        await writeAuditLog({
          actor: session,
          pduId: pdu.id,
          outletId: outlet.id,
          action: auditAction,
          success: true,
          details: {
            bulk: true,
            outletNumber: outlet.outletNumber,
            mode: snmpRes.mode,
            targetHost: snmpRes.targetHost,
            resultingStatus: nextStatus,
            ...(snmpRes.warning ? { warning: snmpRes.warning } : {}),
          },
        });

        results[idx] = {
          outletId: outlet.id,
          outletNumber: outlet.outletNumber,
          label: outlet.label,
          pduName: pdu.name,
          ok: true,
          status: nextStatus,
          warning: snmpRes.warning,
        };
      } catch (snmpErr) {
        const message =
          snmpErr instanceof Error ? snmpErr.message : "SNMP action failed";
        await writeAuditLog({
          actor: session,
          pduId: pdu.id,
          outletId: outlet.id,
          action: auditAction,
          success: false,
          details: { bulk: true, outletNumber: outlet.outletNumber },
          errorMessage: message,
        });

        results[idx] = {
          outletId: outlet.id,
          outletNumber: outlet.outletNumber,
          label: outlet.label,
          pduName: pdu.name,
          ok: false,
          error: session.isAdmin
            ? message
            : "SNMP power command failed. Check audit logs.",
        };
      }
    });

    const summary = summarizeBulkResults(results);
    return NextResponse.json({
      results,
      ...summary,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
