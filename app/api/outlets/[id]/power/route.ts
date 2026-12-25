import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db, outlets, snmpCredentials } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, requireOutletPermission } from "@/lib/authz";
import {
  assertSameOrigin,
  assertUuid,
  enforceRateLimit,
  parseJsonBody,
} from "@/lib/security";
import { getSession } from "@/lib/session";
import { snmpService } from "@/lib/snmp";
import { outletPowerBodySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(req);
    const { id } = await context.params;
    assertUuid(id, "outlet");
    const { session, outlet, pdu } = await requireOutletPermission(
      await getSession(),
      id,
      "outlet_power"
    );
    enforceRateLimit(`power:${session.userId}`, 20, 60_000);

    const json = await parseJsonBody(req);
    const parsed = outletPowerBodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const action = parsed.data.action;
    const auditAction = `OUTLET_${action}`;

    const [credential] = await db
      .select()
      .from(snmpCredentials)
      .where(eq(snmpCredentials.id, pdu.credentialId))
      .limit(1);

    if (!credential) {
      return NextResponse.json(
        { error: "SNMP credential profile not found for parent PDU" },
        { status: 500 }
      );
    }

    try {
      const result = await snmpService.setOutletPower(
        pdu,
        credential,
        outlet.outletNumber,
        action
      );

      const [updatedOutlet] = await db
        .update(outlets)
        .set({
          status: result.resultingStatus ?? outlet.status,
          statusUpdatedAt: new Date(),
        })
        .where(eq(outlets.id, outlet.id))
        .returning();

      await writeAuditLog({
        actor: session,
        pduId: pdu.id,
        outletId: outlet.id,
        action: auditAction,
        success: true,
        details: {
          outletNumber: outlet.outletNumber,
          mode: result.mode,
          targetHost: result.targetHost,
          oid: result.oid,
          resultingStatus: updatedOutlet.status,
        },
      });

      return NextResponse.json({ outlet: updatedOutlet, result });
    } catch (snmpErr) {
      const message = snmpErr instanceof Error ? snmpErr.message : "SNMP action failed";
      await writeAuditLog({
        actor: session,
        pduId: pdu.id,
        outletId: outlet.id,
        action: auditAction,
        success: false,
        details: { outletNumber: outlet.outletNumber },
        errorMessage: message,
      });
      return NextResponse.json(
        {
          error: session.isAdmin
            ? message
            : "SNMP power action failed. Contact an administrator or check audit logs.",
        },
        { status: 502 }
      );
    }
  } catch (err) {
    return handleApiError(err);
  }
}
