import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db, pdus, snmpCredentials } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, requirePduPermission } from "@/lib/authz";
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
      "pdu_power"
    );
    enforceRateLimit(`reboot:${session.userId}`, 5, 60_000);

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
      const result = await snmpService.rebootPdu(pdu, credential);

      await db
        .update(pdus)
        .set({ lastPolledAt: new Date(), updatedAt: new Date() })
        .where(eq(pdus.id, pdu.id));

      await writeAuditLog({
        actor: session,
        pduId: pdu.id,
        action: "PDU_REBOOT",
        success: true,
        details: {
          mode: result.mode,
          targetHost: result.targetHost,
          oid: result.oid,
        },
      });

      return NextResponse.json({ ok: true, result });
    } catch (snmpErr) {
      const message = snmpErr instanceof Error ? snmpErr.message : "SNMP reboot failed";
      await writeAuditLog({
        actor: session,
        pduId: pdu.id,
        action: "PDU_REBOOT",
        success: false,
        errorMessage: message,
      });
      return NextResponse.json(
        {
          error: session.isAdmin
            ? message
            : "SNMP reboot failed. Contact an administrator or check audit logs.",
        },
        { status: 502 }
      );
    }
  } catch (err) {
    return handleApiError(err);
  }
}
