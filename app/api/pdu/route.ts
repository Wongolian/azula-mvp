import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db, outlets, pdus, snmpCredentials } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import {
  getAccessiblePdus,
  getAccessiblePdusPaginated,
  handleApiError,
  requireAdmin,
  requireSession,
  toPublicPdu,
} from "@/lib/authz";
import { encryptSecret } from "@/lib/crypto";
import {
  compareSnmpProbeToModel,
  DEFAULT_OUTLET_MAC,
  findCatalogModel,
  formatDefaultOutletLabel,
} from "@/lib/pdu-models";
import {
  assertSafeSnmpTarget,
  assertSameOrigin,
  parseIntQueryParam,
  parseJsonBody,
} from "@/lib/security";
import { getSession } from "@/lib/session";
import { assertUniqueHostname, assertUniqueMac } from "@/lib/uniqueness";
import {
  runSnmpDiscover,
  runSnmpProbe,
  sanitizeSnmpText,
  type LiveSnmpAuthConfig,
} from "@/lib/snmp";
import { createPduSchema, type InlineSnmpConfig } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildCredentialValues(snmp: InlineSnmpConfig) {
  if (snmp.snmpVersion === "v2c") {
    return {
      snmpVersion: "v2c",
      communityCiphertext: encryptSecret(snmp.community),
      username: "",
      securityLevel: "noAuthNoPriv",
      authProtocol: null,
      authCiphertext: null,
      privProtocol: null,
      privCiphertext: null,
      keyVersion: 1,
    };
  }

  return {
    snmpVersion: "v3",
    communityCiphertext: null,
    username: snmp.username,
    securityLevel: snmp.securityLevel,
    authProtocol: snmp.securityLevel === "noAuthNoPriv" ? null : snmp.authProtocol ?? "SHA",
    authCiphertext:
      snmp.securityLevel !== "noAuthNoPriv" && snmp.authPassword
        ? encryptSecret(snmp.authPassword)
        : null,
    privProtocol: snmp.securityLevel === "authPriv" ? snmp.privProtocol ?? "DES" : null,
    privCiphertext:
      snmp.securityLevel === "authPriv" && snmp.privPassword
        ? encryptSecret(snmp.privPassword)
        : null,
    keyVersion: 1,
  };
}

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

export async function GET(req: NextRequest) {
  try {
    const session = requireSession(await getSession());
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q") ?? undefined;
    const tag = sp.get("tag") ?? undefined;
    const pageParam = sp.get("page");
    const pageSizeParam = sp.get("pageSize");

    if (pageParam || pageSizeParam || tag) {
      const page = parseIntQueryParam(pageParam, 1, 1, 10_000, "page");
      const pageSize = parseIntQueryParam(pageSizeParam, 25, 10, 100, "pageSize");
      const result = await getAccessiblePdusPaginated(session, {
        q,
        tag,
        page,
        pageSize,
      });
      return NextResponse.json({
        pdus: result.items,
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
        totalPages: result.totalPages,
      });
    }

    const items = await getAccessiblePdus(session, q);
    return NextResponse.json({ pdus: items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const session = requireAdmin(await getSession());
    const json = await parseJsonBody(req);
    const parsed = createPduSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;

    await Promise.all([
      assertUniqueHostname(data.fqdn),
      assertUniqueMac(data.macAddress),
    ]);

    const targetHost = (data.ip ?? data.fqdn)!;
    const liveAuth = toLiveAuth(data.snmp);
    const selectedSpec =
      data.model === "__auto__" ? null : findCatalogModel(data.model);

    let resolvedProfile = selectedSpec?.vendorOidProfile ?? data.vendorOidProfile;
    let resolvedOutletCount = selectedSpec?.outletCount ?? data.outletCount;
    let resolvedModel: string | null =
      selectedSpec?.model ?? (data.model === "__auto__" ? null : data.model);
    let verifiedOnline = data.isOnline;

    if (data.model === "__auto__") {
      assertSafeSnmpTarget(targetHost);
      try {
        const discovery = await runSnmpDiscover(targetHost, liveAuth);
        if (!discovery.suggestedProfile) {
          return NextResponse.json(
            {
              error:
                "Auto-discovery could not match a supported vendor OID profile for this device.",
              mismatch: {
                detectedModel: discovery.model,
                detectedProfile: null,
                detectedOutletCount: discovery.outletCount,
              },
            },
            { status: 422 }
          );
        }
        resolvedProfile = discovery.suggestedProfile;
        resolvedModel = sanitizeSnmpText(discovery.model, 120) ?? "Unknown Model";
        resolvedOutletCount = discovery.outletCount ?? data.outletCount ?? 8;
        verifiedOnline = true;
      } catch (snmpErr) {
        return NextResponse.json(
          {
            error:
              snmpErr instanceof Error
                ? `SNMP auto-discovery failed: ${snmpErr.message}`
                : "SNMP auto-discovery failed",
          },
          { status: 422 }
        );
      }
    } else if (data.verifySnmp && selectedSpec) {
      assertSafeSnmpTarget(targetHost);
      try {
        const probe = await runSnmpProbe(
          targetHost,
          selectedSpec.vendorOidProfile,
          liveAuth,
          selectedSpec.model
        );
        const comparison = compareSnmpProbeToModel(selectedSpec, probe);
        if (!comparison.matched) {
          return NextResponse.json(
            {
              error: comparison.reason ?? "PDU model verification failed",
              mismatch: {
                detectedModel: comparison.detectedModel,
                detectedProfile: comparison.detectedProfile,
                detectedOutletCount: comparison.detectedOutletCount,
              },
            },
            { status: 422 }
          );
        }
        verifiedOnline = true;
      } catch (snmpErr) {
        return NextResponse.json(
          {
            error:
              snmpErr instanceof Error
                ? `SNMP verification failed: ${snmpErr.message}`
                : "SNMP verification failed",
          },
          { status: 422 }
        );
      }
    }

    if (!resolvedProfile || !resolvedOutletCount) {
      return NextResponse.json(
        { error: "Unable to determine vendor OID profile or outlet count for this PDU." },
        { status: 400 }
      );
    }

    const finalProfile = resolvedProfile;
    const finalOutletCount = resolvedOutletCount;

    const createdPdu = await db.transaction(async (tx) => {
      const [hiddenCred] = await tx
        .insert(snmpCredentials)
        .values({
          profileName: `pdu-${randomUUID()}`,
          ...buildCredentialValues(data.snmp),
        })
        .returning({ id: snmpCredentials.id });

      const [pdu] = await tx
        .insert(pdus)
        .values({
          name: data.name,
          fqdn: data.fqdn,
          ip: data.ip,
          macAddress: data.macAddress,
          location: data.location,
          outletCount: finalOutletCount,
          vendorOidProfile: finalProfile,
          model: resolvedModel,
          tags: data.tags ?? [],
          credentialId: hiddenCred.id,
          isOnline: verifiedOnline,
          lastPolledAt: data.verifySnmp ? new Date() : null,
        })
        .returning();

      const outletPrefix = data.fqdn || data.name;
      const outletRows = Array.from({ length: finalOutletCount }, (_, idx) => ({
        pduId: pdu.id,
        outletNumber: idx + 1,
        label: formatDefaultOutletLabel(outletPrefix, idx + 1),
        connectedMac: DEFAULT_OUTLET_MAC,
        connectedDeviceName: "",
        status: "UNKNOWN",
      }));

      await tx.insert(outlets).values(outletRows);
      return pdu;
    });

    await writeAuditLog({
      actor: session,
      pduId: createdPdu.id,
      action: "ADMIN_PDU_CREATE",
      success: true,
      details: {
        name: createdPdu.name,
        model: createdPdu.model,
        outletCount: createdPdu.outletCount,
        vendorOidProfile: createdPdu.vendorOidProfile,
        snmpVersion: data.snmp.snmpVersion,
        verifiedSnmp: data.verifySnmp,
      },
    });

    return NextResponse.json({ pdu: toPublicPdu(createdPdu) }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
