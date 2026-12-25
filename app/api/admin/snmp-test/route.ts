import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db, pdus, snmpCredentials } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, requireAdmin } from "@/lib/authz";
import {
  assertSafeSnmpTarget,
  assertSameOrigin,
  enforceRateLimit,
} from "@/lib/security";
import { getSession } from "@/lib/session";
import {
  authFromCredential,
  runLiveSnmpProbe,
  type LiveSnmpAuthConfig,
} from "@/lib/snmp";
import {
  inlineSnmpConfigSchema,
  vendorOidProfileSchema,
  type InlineSnmpConfig,
} from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const snmpTestByPduSchema = z
  .object({
    pduId: z.string().uuid(),
    vendorOidProfile: vendorOidProfileSchema.optional(),
  })
  .strict();

const snmpTestInlineSchema = z
  .object({
    host: z.string().trim().min(1).max(255),
    vendorOidProfile: vendorOidProfileSchema.default("apc"),
    snmp: inlineSnmpConfigSchema,
  })
  .strict();

const snmpTestSchema = z.union([snmpTestByPduSchema, snmpTestInlineSchema]);

function toLiveAuth(snmp: InlineSnmpConfig): LiveSnmpAuthConfig {
  if (snmp.snmpVersion === "v2c") {
    return { snmpVersion: "v2c", community: snmp.community };
  }
  return {
    snmpVersion: "v3",
    username: snmp.username,
    securityLevel: snmp.securityLevel,
    authProtocol: snmp.authProtocol,
    authKey: snmp.authPassword,
    privProtocol: snmp.privProtocol,
    privKey: snmp.privPassword,
  };
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const session = requireAdmin(await getSession());
    enforceRateLimit(`snmp-test:${session.userId}`, 15, 60_000);
    const json = await req.json().catch(() => null);
    const parsed = snmpTestSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    let targetHost: string;
    let profileId: string;
    let auth: LiveSnmpAuthConfig;
    let auditPduId: string | null = null;

    if ("pduId" in parsed.data) {
      const [pdu] = await db
        .select()
        .from(pdus)
        .where(eq(pdus.id, parsed.data.pduId))
        .limit(1);
      if (!pdu) {
        return NextResponse.json({ error: "PDU not found" }, { status: 404 });
      }
      const [cred] = await db
        .select()
        .from(snmpCredentials)
        .where(eq(snmpCredentials.id, pdu.credentialId))
        .limit(1);
      if (!cred) {
        return NextResponse.json(
          { error: "SNMP credentials not found for this PDU" },
          { status: 500 }
        );
      }
      targetHost = pdu.ip ?? pdu.fqdn ?? "";
      profileId = parsed.data.vendorOidProfile ?? pdu.vendorOidProfile;
      auth = authFromCredential(cred);
      auditPduId = pdu.id;
    } else {
      targetHost = parsed.data.host;
      profileId = parsed.data.vendorOidProfile;
      auth = toLiveAuth(parsed.data.snmp);
    }

    assertSafeSnmpTarget(targetHost);

    try {
      const probe = await runLiveSnmpProbe(targetHost, profileId, auth);

      await writeAuditLog({
        actor: session,
        pduId: auditPduId,
        action: "ADMIN_SNMP_TEST",
        success: true,
        details: {
          host: targetHost,
          vendorOidProfile: profileId,
          latencyMs: probe.latencyMs,
          model: probe.model,
        },
      });

      return NextResponse.json({ ok: true, probe });
    } catch (snmpErr) {
      const message =
        snmpErr instanceof Error ? snmpErr.message : "SNMP probe failed";

      await writeAuditLog({
        actor: session,
        pduId: auditPduId,
        action: "ADMIN_SNMP_TEST",
        success: false,
        details: { host: targetHost, vendorOidProfile: profileId },
        errorMessage: message,
      });

      return NextResponse.json({ error: message }, { status: 502 });
    }
  } catch (err) {
    return handleApiError(err);
  }
}
