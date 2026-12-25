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
  runLiveSnmpDiscover,
  type LiveSnmpAuthConfig,
} from "@/lib/snmp";
import {
  inlineSnmpConfigSchema,
  normalizeOptionalString,
  type InlineSnmpConfig,
} from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const walkRootSchema = z
  .string()
  .trim()
  .max(128)
  .optional()
  .nullable()
  .transform((v) => normalizeOptionalString(v));

const discoverByPduSchema = z
  .object({
    pduId: z.string().uuid(),
    walkRootOid: walkRootSchema,
  })
  .strict();

const discoverInlineSchema = z
  .object({
    host: z.string().trim().min(1).max(255),
    snmp: inlineSnmpConfigSchema,
    walkRootOid: walkRootSchema,
  })
  .strict();

const discoverSchema = z.union([discoverByPduSchema, discoverInlineSchema]);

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
    enforceRateLimit(`snmp-discover:${session.userId}`, 10, 60_000);
    const json = await req.json().catch(() => null);
    const parsed = discoverSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    let targetHost: string;
    let auth: LiveSnmpAuthConfig;
    let auditPduId: string | null = null;
    const walkRootOid = parsed.data.walkRootOid ?? null;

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
      auth = authFromCredential(cred);
      auditPduId = pdu.id;
    } else {
      targetHost = parsed.data.host;
      auth = toLiveAuth(parsed.data.snmp);
    }

    assertSafeSnmpTarget(targetHost);

    try {
      const discovery = await runLiveSnmpDiscover(targetHost, auth, walkRootOid);

      await writeAuditLog({
        actor: session,
        pduId: auditPduId,
        action: "ADMIN_SNMP_DISCOVER",
        success: true,
        details: {
          host: targetHost,
          suggestedProfile: discovery.suggestedProfile,
          model: discovery.model,
          outletCount: discovery.outletCount,
          walkEntriesCount: discovery.walkEntries.length,
          latencyMs: discovery.latencyMs,
        },
      });

      return NextResponse.json({ ok: true, discovery });
    } catch (snmpErr) {
      const message =
        snmpErr instanceof Error ? snmpErr.message : "SNMP discovery failed";

      await writeAuditLog({
        actor: session,
        pduId: auditPduId,
        action: "ADMIN_SNMP_DISCOVER",
        success: false,
        details: { host: targetHost, walkRootOid },
        errorMessage: message,
      });

      return NextResponse.json({ error: message }, { status: 502 });
    }
  } catch (err) {
    return handleApiError(err);
  }
}
