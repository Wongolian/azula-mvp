import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

import { and, eq, isNull } from "drizzle-orm";
import {
  accessGrants,
  auditLogs,
  db,
  outlets,
  pdus,
  pool,
  snmpCredentials,
  teams,
} from "./index";
import { encryptSecret } from "../lib/crypto";

async function ensureTeam(name: string, externalGroupId: string) {
  const [existing] = await db
    .select()
    .from(teams)
    .where(eq(teams.externalGroupId, externalGroupId))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(teams)
    .values({ name, externalGroupId })
    .returning();
  return created;
}

async function ensureCredential(input: {
  profileName: string;
  username: string;
  securityLevel: "noAuthNoPriv" | "authNoPriv" | "authPriv";
  authProtocol: string | null;
  authPassword: string | null;
  privProtocol: string | null;
  privPassword: string | null;
}) {
  const [existing] = await db
    .select()
    .from(snmpCredentials)
    .where(eq(snmpCredentials.profileName, input.profileName))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(snmpCredentials)
    .values({
      profileName: input.profileName,
      username: input.username,
      securityLevel: input.securityLevel,
      authProtocol: input.authProtocol,
      authCiphertext: input.authPassword ? encryptSecret(input.authPassword) : null,
      privProtocol: input.privProtocol,
      privCiphertext: input.privPassword ? encryptSecret(input.privPassword) : null,
      keyVersion: 1,
    })
    .returning();
  return created;
}

async function ensurePdu(input: {
  name: string;
  fqdn: string;
  ip: string;
  macAddress: string;
  location: string;
  outletCount: number;
  vendorOidProfile: "apc" | "raritan" | "eaton" | "cyberpower";
  credentialId: string;
  outletSeeds: Record<number, { label: string; connectedMac: string; connectedDeviceName: string; status: "ON" | "OFF" }>;
}) {
  let [pdu] = await db.select().from(pdus).where(eq(pdus.fqdn, input.fqdn)).limit(1);

  if (!pdu) {
    [pdu] = await db
      .insert(pdus)
      .values({
        name: input.name,
        fqdn: input.fqdn,
        ip: input.ip,
        macAddress: input.macAddress,
        location: input.location,
        outletCount: input.outletCount,
        vendorOidProfile: input.vendorOidProfile,
        credentialId: input.credentialId,
        isOnline: true,
        lastPolledAt: new Date(),
      })
      .returning();
  }

  for (let n = 1; n <= input.outletCount; n++) {
    const seedInfo = input.outletSeeds[n];
    await db
      .insert(outlets)
      .values({
        pduId: pdu.id,
        outletNumber: n,
        label: seedInfo?.label ?? `Outlet ${n}`,
        connectedMac: seedInfo?.connectedMac ?? null,
        connectedDeviceName: seedInfo?.connectedDeviceName ?? "",
        status: seedInfo?.status ?? "ON",
        statusUpdatedAt: new Date(),
      })
      .onConflictDoNothing();
  }

  return pdu;
}

async function ensureGrant(input: {
  principalType: "user" | "team";
  userSub?: string;
  teamId?: string;
  pduId: string;
  outletId?: string | null;
  role: "viewer" | "outlet_power" | "pdu_power";
}) {
  const outletCond = input.outletId
    ? eq(accessGrants.outletId, input.outletId)
    : isNull(accessGrants.outletId);

  const principalCond =
    input.principalType === "user"
      ? and(eq(accessGrants.principalType, "user"), eq(accessGrants.userSub, input.userSub!))
      : and(eq(accessGrants.principalType, "team"), eq(accessGrants.teamId, input.teamId!));

  const [existing] = await db
    .select()
    .from(accessGrants)
    .where(and(principalCond, eq(accessGrants.pduId, input.pduId), outletCond))
    .limit(1);

  if (existing) return existing;

  const [created] = await db
    .insert(accessGrants)
    .values({
      principalType: input.principalType,
      userSub: input.principalType === "user" ? input.userSub! : null,
      teamId: input.principalType === "team" ? input.teamId! : null,
      pduId: input.pduId,
      outletId: input.outletId ?? null,
      role: input.role,
    })
    .returning();
  return created;
}

async function main() {
  console.log("Seeding Azula PDU Management database...");

  const netopsTeam = await ensureTeam("NetOps Team", "group-netops");
  await ensureTeam("Lab Engineering", "group-lab");

  const apcCred = await ensureCredential({
    profileName: "apc-lab-authpriv",
    username: "azula_apc_v3",
    securityLevel: "authPriv",
    authProtocol: "SHA256",
    authPassword: "mock-apc-auth-secret",
    privProtocol: "AES",
    privPassword: "mock-apc-priv-secret",
  });

  const raritanCred = await ensureCredential({
    profileName: "raritan-core-authpriv",
    username: "azula_raritan_v3",
    securityLevel: "authPriv",
    authProtocol: "SHA",
    authPassword: "mock-raritan-auth-secret",
    privProtocol: "AES",
    privPassword: "mock-raritan-priv-secret",
  });

  const edgePdu = await ensurePdu({
    name: "Edge Rack A1 PDU",
    fqdn: "pdu-a1.lab.internal",
    ip: "10.10.1.11",
    macAddress: "00:c0:b7:11:22:33",
    location: "Rack A1 - Edge Closet",
    outletCount: 8,
    vendorOidProfile: "apc",
    credentialId: apcCred.id,
    outletSeeds: {
      1: { label: "Core Switch A", connectedMac: "dc:a6:32:10:10:01", connectedDeviceName: "sw-edge-a1", status: "ON" },
      2: { label: "Firewall Primary", connectedMac: "dc:a6:32:10:10:02", connectedDeviceName: "fw-edge-01", status: "ON" },
      3: { label: "KVM Console", connectedMac: "b8:27:eb:20:30:03", connectedDeviceName: "kvm-a1", status: "ON" },
      4: { label: "Spare Uplink", connectedMac: "00:1b:21:44:55:04", connectedDeviceName: "uplink-spare", status: "OFF" },
    },
  });

  const corePdu = await ensurePdu({
    name: "Core Lab B2 PDU",
    fqdn: "pdu-b2.lab.internal",
    ip: "10.10.2.22",
    macAddress: "00:0d:5d:44:55:66",
    location: "Rack B2 - Core Lab",
    outletCount: 24,
    vendorOidProfile: "raritan",
    credentialId: raritanCred.id,
    outletSeeds: {
      1: { label: "Proxmox Node 01", connectedMac: "3c:ec:ef:88:01:01", connectedDeviceName: "pve-node-01", status: "ON" },
      2: { label: "Proxmox Node 02", connectedMac: "3c:ec:ef:88:01:02", connectedDeviceName: "pve-node-02", status: "ON" },
      3: { label: "TrueNAS Storage", connectedMac: "ac:1f:6b:77:02:03", connectedDeviceName: "nas-core-01", status: "ON" },
      4: { label: "GPU Worker 01", connectedMac: "70:85:c2:99:03:04", connectedDeviceName: "gpu-lab-01", status: "OFF" },
      5: { label: "Out-of-Band Switch", connectedMac: "e4:f0:42:55:04:05", connectedDeviceName: "oob-sw-b2", status: "ON" },
    },
  });

  // NetOps Team grants
  await ensureGrant({
    principalType: "team",
    teamId: netopsTeam.id,
    pduId: edgePdu.id,
    role: "pdu_power",
  });
  await ensureGrant({
    principalType: "team",
    teamId: netopsTeam.id,
    pduId: corePdu.id,
    role: "outlet_power",
  });

  // Individual user grants (mock-sub-dev): outlets 1 & 2 on Edge Rack A1, viewer on Core Lab B2
  const edgeOutlets = await db
    .select()
    .from(outlets)
    .where(eq(outlets.pduId, edgePdu.id));

  for (const num of [1, 2]) {
    const targetOutlet = edgeOutlets.find((o) => o.outletNumber === num);
    if (targetOutlet) {
      await ensureGrant({
        principalType: "user",
        userSub: "mock-sub-dev",
        pduId: edgePdu.id,
        outletId: targetOutlet.id,
        role: "outlet_power",
      });
    }
  }

  await ensureGrant({
    principalType: "user",
    userSub: "mock-sub-dev",
    pduId: corePdu.id,
    role: "viewer",
  });

  // Initial seed audit entry if audit_logs is empty
  const existingLogs = await db.select({ id: auditLogs.id }).from(auditLogs).limit(1);
  if (existingLogs.length === 0) {
    await db.insert(auditLogs).values({
      actorSub: "system-seed",
      actorEmail: "system@azula.local",
      pduId: edgePdu.id,
      action: "SEED_INITIALIZED",
      success: true,
      details: { message: "Seeded sample PDUs, credentials, teams, and RBAC grants" },
    });
  }

  console.log("Seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
