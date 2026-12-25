import { and, eq } from "drizzle-orm";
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
import { snmpService } from "@/lib/snmp";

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
        { error: "PDU was polled recently. Please wait 10 seconds before polling again." },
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

    try {
      const pollResult = await snmpService.pollPduOutlets(pdu, credential);
      const now = new Date();

      await db.transaction(async (tx) => {
        await tx
          .update(pdus)
          .set({
            isOnline: true,
            lastPolledAt: now,
            updatedAt: now,
            ...(pollResult.probe.model ? { model: pollResult.probe.model } : {}),
          })
          .where(eq(pdus.id, pdu.id));

        const existingOutlets = await tx
          .select()
          .from(outlets)
          .where(eq(outlets.pduId, pdu.id));

        const byNumber = new Map(existingOutlets.map((o) => [o.outletNumber, o]));

        for (const polled of pollResult.outlets) {
          const existing = byNumber.get(polled.outletNumber);
          if (!existing) continue;

          const shouldUpdateLabel =
            Boolean(polled.label) &&
            (existing.label.trim() === "" ||
              existing.label === `Outlet ${polled.outletNumber}`);

          await tx
            .update(outlets)
            .set({
              status: polled.status,
              statusUpdatedAt: now,
              ...(shouldUpdateLabel ? { label: polled.label } : {}),
            })
            .where(and(eq(outlets.id, existing.id), eq(outlets.pduId, pdu.id)));
        }
      });

      await writeAuditLog({
        actor: session,
        pduId: pdu.id,
        action: "PDU_POLL",
        success: true,
        details: {
          mode: pollResult.mode,
          targetHost: pollResult.targetHost,
          latencyMs: pollResult.latencyMs,
          model: pollResult.probe.model,
          outletCount: pollResult.outlets.length,
        },
      });

      const updatedView = await getPduWithAccessibleOutlets(session, pdu.id);
      return NextResponse.json({
        ...updatedView,
        probe: pollResult.probe,
        latencyMs: pollResult.latencyMs,
        mode: pollResult.mode,
      });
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
  } catch (err) {
    return handleApiError(err);
  }
}
