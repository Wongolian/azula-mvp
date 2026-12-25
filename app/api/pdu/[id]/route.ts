import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db, pdus, snmpCredentials } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import {
  getPduWithAccessibleOutlets,
  handleApiError,
  requireAdmin,
  requireSession,
  toPublicPdu,
} from "@/lib/authz";
import { encryptSecret } from "@/lib/crypto";
import { findCatalogModel } from "@/lib/pdu-models";
import { assertSameOrigin, assertUuid, parseJsonBody } from "@/lib/security";
import { getSession } from "@/lib/session";
import { assertUniqueHostname, assertUniqueMac } from "@/lib/uniqueness";
import { updatePduSchema, type InlineSnmpConfig } from "@/lib/validation";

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
  };
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    assertUuid(id, "PDU");
    const session = requireSession(await getSession());
    const data = await getPduWithAccessibleOutlets(session, id);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(req);
    const { id } = await context.params;
    assertUuid(id, "PDU");
    const session = requireAdmin(await getSession());

    const json = await parseJsonBody(req);
    const parsed = updatePduSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const [existing] = await db.select().from(pdus).where(eq(pdus.id, id)).limit(1);
    if (!existing) {
      return NextResponse.json({ error: "PDU not found" }, { status: 404 });
    }

    const nextFqdn = parsed.data.fqdn !== undefined ? parsed.data.fqdn : existing.fqdn;
    const nextIp = parsed.data.ip !== undefined ? parsed.data.ip : existing.ip;
    if (!nextFqdn && !nextIp) {
      return NextResponse.json(
        { error: "PDU must have at least an FQDN or an IP address" },
        { status: 400 }
      );
    }

    const { snmp: snmpInput, ...pduFields } = parsed.data;
    await Promise.all([
      pduFields.fqdn !== undefined
        ? assertUniqueHostname(pduFields.fqdn, id)
        : Promise.resolve(),
      pduFields.macAddress !== undefined
        ? assertUniqueMac(pduFields.macAddress, { excludePduId: id })
        : Promise.resolve(),
    ]);

    const catalogMatch = findCatalogModel(pduFields.model);
    if (catalogMatch && !pduFields.vendorOidProfile) {
      pduFields.vendorOidProfile = catalogMatch.vendorOidProfile;
    }

    const updated = await db.transaction(async (tx) => {
      let nextCredentialId = existing.credentialId;

      if (snmpInput) {
        const credValues = buildCredentialValues(snmpInput);
        const otherUsers = await tx
          .select({ id: pdus.id })
          .from(pdus)
          .where(
            and(
              eq(pdus.credentialId, existing.credentialId),
              ne(pdus.id, existing.id)
            )
          )
          .limit(1);

        if (otherUsers.length > 0) {
          const [createdCred] = await tx
            .insert(snmpCredentials)
            .values({
              profileName: `pdu-${randomUUID()}`,
              ...credValues,
              keyVersion: 1,
            })
            .returning({ id: snmpCredentials.id });
          nextCredentialId = createdCred.id;
        } else {
          await tx
            .update(snmpCredentials)
            .set(credValues)
            .where(eq(snmpCredentials.id, existing.credentialId));
        }
      }

      const [row] = await tx
        .update(pdus)
        .set({
          ...pduFields,
          credentialId: nextCredentialId,
          updatedAt: new Date(),
        })
        .where(eq(pdus.id, id))
        .returning();

      return row;
    });

    await writeAuditLog({
      actor: session,
      pduId: updated.id,
      action: "ADMIN_PDU_UPDATE",
      success: true,
      details: {
        updatedFields: Object.keys(parsed.data),
        snmpUpdated: Boolean(snmpInput),
      },
    });

    return NextResponse.json({ pdu: toPublicPdu(updated) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(req);
    const { id } = await context.params;
    assertUuid(id, "PDU");
    const session = requireAdmin(await getSession());

    const [existing] = await db.select().from(pdus).where(eq(pdus.id, id)).limit(1);
    if (!existing) {
      return NextResponse.json({ error: "PDU not found" }, { status: 404 });
    }

    await db.transaction(async (tx) => {
      await tx.delete(pdus).where(eq(pdus.id, id));
      const remaining = await tx
        .select({ id: pdus.id })
        .from(pdus)
        .where(eq(pdus.credentialId, existing.credentialId))
        .limit(1);
      if (remaining.length === 0) {
        await tx
          .delete(snmpCredentials)
          .where(eq(snmpCredentials.id, existing.credentialId));
      }
    });

    await writeAuditLog({
      actor: session,
      pduId: null,
      action: "ADMIN_PDU_DELETE",
      success: true,
      details: {
        deletedPduId: existing.id,
        name: existing.name,
        fqdn: existing.fqdn,
        ip: existing.ip,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
