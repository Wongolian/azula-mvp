import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

import { eq } from "drizzle-orm";
import {
  accessGrants,
  db,
  outlets,
  pdus,
  pool,
  snmpCredentials,
  teams,
} from "./index";
import { encryptSecret } from "../lib/crypto";
import {
  DEFAULT_OUTLET_MAC,
  findCatalogModel,
  formatDefaultOutletLabel,
} from "../lib/pdu-models";

interface TestPduSpec {
  name: string;
  fqdn: string;
  ip: string;
  macAddress: string;
  location: string;
  model: string;
  tags: string[];
}

const TEST_PDUS: TestPduSpec[] = [
  {
    name: "EAV-TEST-APC-01",
    fqdn: "EAV-TEST-APC-01",
    ip: "10.99.1.11",
    macAddress: "02:de:00:00:01:01",
    location: "Demo Sandbox - Rack T1 (8 Outlets)",
    model: "AP7900B",
    tags: ["Test", "demo", "ea-vancouver"],
  },
  {
    name: "EAV-TEST-APC-02",
    fqdn: "EAV-TEST-APC-02",
    ip: "10.99.1.12",
    macAddress: "02:de:00:00:01:02",
    location: "Demo Sandbox - Rack T2 (24 Outlets)",
    model: "AP8932",
    tags: ["Test", "demo", "ea-vancouver"],
  },
  {
    name: "EAC-TEST-TRIPP-01",
    fqdn: "EAC-TEST-TRIPP-01",
    ip: "10.99.2.11",
    macAddress: "02:de:00:00:02:01",
    location: "Demo Sandbox - Lab T3 (24 Outlets)",
    model: "PDUMVR30HVNETLX",
    tags: ["Test", "demo", "ea-central"],
  },
];

function deterministicMac(pduIdx: number, outletNum: number): string {
  return [
    "02",
    "de",
    "00",
    pduIdx.toString(16).padStart(2, "0"),
    "01",
    outletNum.toString(16).padStart(2, "0"),
  ].join(":");
}

async function main() {
  console.log("Seeding interactive 'Test'-tagged demo PDUs...");

  const [netopsTeam] = await db
    .select()
    .from(teams)
    .where(eq(teams.externalGroupId, "group-netops"))
    .limit(1);

  let createdCount = 0;

  for (let i = 0; i < TEST_PDUS.length; i++) {
    const item = TEST_PDUS[i];
    const [existing] = await db
      .select({ id: pdus.id })
      .from(pdus)
      .where(eq(pdus.fqdn, item.fqdn))
      .limit(1);

    if (existing) {
      console.log(`Test PDU ${item.fqdn} already exists — skipping.`);
      continue;
    }

    const spec = findCatalogModel(item.model);
    if (!spec) continue;

    const profileName = `test-demo-${item.fqdn.toLowerCase()}`;
    let [cred] = await db
      .select({ id: snmpCredentials.id })
      .from(snmpCredentials)
      .where(eq(snmpCredentials.profileName, profileName))
      .limit(1);

    if (!cred) {
      [cred] = await db
        .insert(snmpCredentials)
        .values({
          profileName,
          snmpVersion: "v3",
          username: "azula_demo_v3",
          securityLevel: "authPriv",
          authProtocol: "SHA",
          authCiphertext: encryptSecret(`demo-auth-${i}`),
          privProtocol: "DES",
          privCiphertext: encryptSecret(`demo-priv-${i}`),
          keyVersion: 1,
        })
        .returning({ id: snmpCredentials.id });
    }

    const [pdu] = await db
      .insert(pdus)
      .values({
        name: item.name,
        fqdn: item.fqdn,
        ip: item.ip,
        macAddress: item.macAddress,
        location: item.location,
        outletCount: spec.outletCount,
        vendorOidProfile: spec.vendorOidProfile,
        model: spec.model,
        tags: item.tags,
        credentialId: cred.id,
        isOnline: true,
        lastPolledAt: new Date(),
      })
      .returning();

    const outletRows = Array.from({ length: spec.outletCount }, (_, idx) => {
      const n = idx + 1;
      const isWarnSlot = n === 7 || n === 23;
      const isErrorSlot = n === 8 || n === 24;
      const deviceName = isWarnSlot
        ? `DEMO-SLOW-${String(n).padStart(2, "0")}`
        : isErrorSlot
          ? `DEMO-LOCKED-${String(n).padStart(2, "0")}`
          : n % 2 === 1
            ? `DEMO-PS5-${String(n).padStart(2, "0")}`
            : `DEMO-XBOX-${String(n).padStart(2, "0")}`;

      return {
        pduId: pdu.id,
        outletNumber: n,
        label: formatDefaultOutletLabel(item.fqdn, n),
        connectedMac: n === 6 ? DEFAULT_OUTLET_MAC : deterministicMac(i + 1, n),
        connectedDeviceName: deviceName,
        status: n % 3 === 0 ? "OFF" : "ON",
        statusUpdatedAt: new Date(),
      };
    });

    await db.insert(outlets).values(outletRows);

    if (netopsTeam) {
      await db.insert(accessGrants).values({
        principalType: "team",
        teamId: netopsTeam.id,
        pduId: pdu.id,
        role: "pdu_power",
      });
    }

    await db.insert(accessGrants).values({
      principalType: "user",
      userSub: "mock-sub-dev",
      pduId: pdu.id,
      role: "outlet_power",
    });

    createdCount++;
    console.log(
      `Created ${item.fqdn} (${spec.model}, ${spec.outletCount} outlets, tags: ${item.tags.join(", ")})`
    );
  }

  console.log(`Test PDU seed complete (${createdCount} created).`);
}

main()
  .catch((err) => {
    console.error("Test PDU seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
