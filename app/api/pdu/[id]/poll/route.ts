import { and, eq, inArray } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db, outlets, pdus, snmpCredentials } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import {
  getPduWithAccessibleOutlets,
  handleApiError,
  requirePduPermission,
} from "@/lib/authz";
import { assertSameOrigin, assertUuid, enforceRateLimit } from "@/lib/security";
import { getSession } from "@/lib/session";
import { sanitizeSnmpText, snmpService, type SnmpPollResult } from "@/lib/snmp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(req);
    const { id } = await context.params;
    assertUuid(id, "PDU");
    const { session, pdu } = await requirePduPermission(
      await getSession(),
      id,
      "viewer"
    );

    enforceRateLimit(`poll:${session.userId}`, 6, 60_000);
    if (
      !session.isAdmin &&
      pdu.lastPolledAt &&
      Date.now() - pdu.lastPolledAt.getTime() < 10_000
    ) {
      return NextResponse.json(
        {
          error:
            "PDU was polled recently. Please wait 10 seconds before polling again.",
        },
        { status: 429 }
      );
    }

    const [credential] = await db
      .select()
      .from(snmpCredentials)
      .where(eq(snmpCredentials.id, pdu.credentialId))
      .limit(1);

    if (!credential) {
      return NextResponse.json(
        { error: "SNMP credential profile not found for this PDU" },
        { status: 500 }
      );
    }

    const existingOutlets = await db
      .select({
        id: outlets.id,
        outletNumber: outlets.outletNumber,
        status: outlets.status,
        label: outlets.label,
      })
      .from(outlets)
      .where(eq(outlets.pduId, pdu.id));

    let pollResult: SnmpPollResult;
    try {
      pollResult = await snmpService.pollPduOutlets(
        pdu,
        credential,
        existingOutlets
      );
    } catch (snmpErr) {
      const message =
        snmpErr instanceof Error ? snmpErr.message : "SNMP poll failed";

      await db
        .update(pdus)
        .set({ isOnline: false, updatedAt: new Date() })
        .where(eq(pdus.id, pdu.id));

      await writeAuditLog({
        actor: session,
        pduId: pdu.id,
        action: "PDU_POLL",
        success: false,
        errorMessage: message,
      });

      return NextResponse.json(
        {
          error: session.isAdmin
            ? message
            : "SNMP poll failed. Contact an administrator or check audit logs.",
        },
        { status: 502 }
      );
    }

    const now = new Date();
    const safeModel = sanitizeSnmpText(pollResult.probe.model, 120);

    try {
      await db.transaction(async (tx) => {
        await tx
          .update(pdus)
          .set({
            isOnline: true,
            lastPolledAt: now,
            updatedAt: now,
            ...(pollResult.mode === "live" && safeModel
              ? { model: safeModel }
              : {}),
          })
          .where(eq(pdus.id, pdu.id));

        const byNumber = new Map(
          existingOutlets.map((o) => [o.outletNumber, o])
        );
        const idsByStatus = new Map<string, string[]>();
        const labelUpdates: Array<{ id: string; label: string }> = [];

        for (const polled of pollResult.outlets) {
          const existing = byNumber.get(polled.outletNumber);
          if (!existing) continue;

          if (existing.status !== polled.status) {
            const list = idsByStatus.get(polled.status) ?? [];
            list.push(existing.id);
            idsByStatus.set(polled.status, list);
          }

          const safeLabel = sanitizeSnmpText(polled.label, 120);
          const shouldUpdateLabel =
            Boolean(safeLabel) &&
            (existing.label.trim() === "" ||
              existing.label === `Outlet ${polled.outletNumber}`);

          if (shouldUpdateLabel && safeLabel) {
            labelUpdates.push({ id: existing.id, label: safeLabel });
          }
        }

        // Batched status updates (at most 3 queries: ON, OFF, UNKNOWN)
        for (const [status, ids] of idsByStatus.entries()) {
          await tx
            .update(outlets)
            .set({
              status,
              statusUpdatedAt: now,
            })
            .where(and(eq(outlets.pduId, pdu.id), inArray(outlets.id, ids)));
        }

        for (const item of labelUpdates) {
          await tx
            .update(outlets)
            .set({ label: item.label })
            .where(and(eq(outlets.id, item.id), eq(outlets.pduId, pdu.id)));
        }
      });
    } catch (dbErr) {
      // Do NOT mark the PDU offline when the SNMP poll succeeded but DB save failed
      console.error("[PDU Poll Persistence Error]", dbErr);
      return NextResponse.json(
        {
          error:
            "PDU responded to poll, but failed to persist updated outlet statuses.",
        },
        { status: 500 }
      );
    }

    await writeAuditLog({
      actor: session,
      pduId: pdu.id,
      action: "PDU_POLL",
      success: true,
      details: {
        mode: pollResult.mode,
        targetHost: pollResult.targetHost,
        latencyMs: pollResult.latencyMs,
        model: safeModel,
        outletCount: pollResult.outlets.length,
        ...(pollResult.warning ? { warning: pollResult.warning } : {}),
      },
    });

    const updatedView = await getPduWithAccessibleOutlets(session, pdu.id);
    return NextResponse.json({
      ...updatedView,
      probe: pollResult.probe,
      latencyMs: pollResult.latencyMs,
      mode: pollResult.mode,
      warning: pollResult.warning,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
