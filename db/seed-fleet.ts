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

const DEVICE_TYPES = [
  "XBOX",
  "PS4",
  "PS5",
  "PC",
  "MAC",
  "SWITCH",
  "DEVKIT",
] as const;

const TAG_POOLS = [
  ["ea-vancouver", "console-farm"],
  ["ea-central", "qa-lab"],
  ["ea-vancouver", "cert-lab"],
  ["ea-central", "automation"],
  ["prod-rack", "qa-lab"],
  ["console-farm", "automation"],
];

function deterministicMac(prefixByte: number, index: number): string {
  const b2 = (index >> 24) & 0xff;
  const b3 = (index >> 16) & 0xff;
  const b4 = (index >> 8) & 0xff;
  const b5 = index & 0xff;
  return [
    "02",
    prefixByte.toString(16).padStart(2, "0"),
    b2.toString(16).padStart(2, "0"),
    b3.toString(16).padStart(2, "0"),
    b4.toString(16).padStart(2, "0"),
    b5.toString(16).padStart(2, "0"),
  ].join(":");
}

async function main() {
  console.log("Seeding 40-PDU mock fleet into Neon (pdu_mgmt)...");

  const existingPdus = await db
    .select({
      fqdn: pdus.fqdn,
      macAddress: pdus.macAddress,
    })
    .from(pdus);

  const usedHostnames = new Set(
    existingPdus.map((p) => p.fqdn?.toLowerCase()).filter(Boolean)
  );
  const usedMacs = new Set(
    existingPdus.map((p) => p.macAddress?.toLowerCase()).filter(Boolean)
  );

  const existingOutlets = await db
    .select({ connectedMac: outlets.connectedMac })
    .from(outlets);
  for (const o of existingOutlets) {
    if (o.connectedMac && o.connectedMac !== DEFAULT_OUTLET_MAC) {
      usedMacs.add(o.connectedMac.toLowerCase());
    }
  }

  const [netopsTeam] = await db
    .select()
    .from(teams)
    .where(eq(teams.externalGroupId, "group-netops"))
    .limit(1);

  // 40 PDUs (~95% APC & Tripp Lite: 20 APC, 18 Tripp Lite, 1 CyberPower, 1 Server Tech)
  const modelPlan: string[] = [
    ...Array(8).fill("AP7900B"),
    ...Array(6).fill("AP8932"),
    ...Array(4).fill("AP8962"),
    ...Array(2).fill("APDU9953"),
    ...Array(8).fill("PDU15NETLX"),
    ...Array(6).fill("PDUMH15NET2LX"),
    ...Array(4).fill("PDUMVR30HVNETLX"),
    "PDU 41003",
    "PRO3X-C3WG36RL-DFJE2MT2",
  ];

  let pduMacSeq = 100;
  let outletMacSeq = 10_000;
  let createdPdus = 0;
  let createdOutlets = 0;

  for (let i = 0; i < modelPlan.length; i++) {
    const modelName = modelPlan[i];
    const spec = findCatalogModel(modelName);
    if (!spec) continue;

    const site = i % 2 === 0 ? "EAV" : "EAC";
    const hostname =
      i % 3 === 0
        ? `${site}-${100 + i}-${(i % 4) + 1}-${String(10 + (i % 80)).padStart(2, "0")}`
        : `${site}-PDU-${String(2000000 + i * 137).padStart(7, "0")}`;

    if (usedHostnames.has(hostname.toLowerCase())) {
      continue;
    }
    usedHostnames.add(hostname.toLowerCase());

    let pduMac = deterministicMac(0xaa, pduMacSeq++);
    while (usedMacs.has(pduMac)) {
      pduMac = deterministicMac(0xaa, pduMacSeq++);
    }
    usedMacs.add(pduMac);

    const ip = `10.${20 + Math.floor(i / 20)}.${(i % 10) + 1}.${100 + i}`;
    const location =
      site === "EAV"
        ? `EA Vancouver - Rack ${String.fromCharCode(65 + (i % 6))}${(i % 8) + 1}`
        : `EA Central - Lab ${String.fromCharCode(65 + (i % 5))}${(i % 6) + 1}`;
    const tags = TAG_POOLS[i % TAG_POOLS.length];
    const isOnline = i % 15 !== 14; // ~93% online

    const [cred] = await db
      .insert(snmpCredentials)
      .values({
        profileName: `fleet-${hostname.toLowerCase()}`,
        snmpVersion: "v3",
        username: "azula_fleet_v3",
        securityLevel: "authPriv",
        authProtocol: "SHA",
        authCiphertext: encryptSecret(`fleet-auth-${i}`),
        privProtocol: "DES",
        privCiphertext: encryptSecret(`fleet-priv-${i}`),
        keyVersion: 1,
      })
      .returning({ id: snmpCredentials.id });

    const [pdu] = await db
      .insert(pdus)
      .values({
        name: hostname,
        fqdn: hostname,
        ip,
        macAddress: pduMac,
        location,
        outletCount: spec.outletCount,
        vendorOidProfile: spec.vendorOidProfile,
        model: spec.model,
        tags,
        credentialId: cred.id,
        isOnline,
        lastPolledAt: new Date(),
      })
      .returning();

    const outletRows = [];
    for (let n = 1; n <= spec.outletCount; n++) {
      const seed = (i * 131 + n * 17) % 100;
      const isSpare = seed >= 80; // ~20% spare outlets on default MAC
      const deviceType = DEVICE_TYPES[(i + n) % DEVICE_TYPES.length];
      const deviceNum = String(((i * 7 + n) % 89) + 10);

      let connectedMac = DEFAULT_OUTLET_MAC;
      let connectedDeviceName = "";
      if (!isSpare) {
        let candidate = deterministicMac(0xbb, outletMacSeq++);
        while (usedMacs.has(candidate)) {
          candidate = deterministicMac(0xbb, outletMacSeq++);
        }
        usedMacs.add(candidate);
        connectedMac = candidate;
        connectedDeviceName = `${deviceType}-${deviceNum}`;
      }

      const status =
        seed % 16 === 15 ? "UNKNOWN" : seed % 4 === 0 ? "OFF" : "ON";

      outletRows.push({
        pduId: pdu.id,
        outletNumber: n,
        label: formatDefaultOutletLabel(hostname, n),
        connectedMac,
        connectedDeviceName,
        status,
        statusUpdatedAt: new Date(),
      });
    }

    await db.insert(outlets).values(outletRows);

    if (netopsTeam && i < 30) {
      await db.insert(accessGrants).values({
        principalType: "team",
        teamId: netopsTeam.id,
        pduId: pdu.id,
        role: i % 2 === 0 ? "pdu_power" : "outlet_power",
      });
    }

    if (i < 12) {
      await db.insert(accessGrants).values({
        principalType: "user",
        userSub: "mock-sub-dev",
        pduId: pdu.id,
        role: i < 6 ? "outlet_power" : "viewer",
      });
    }

    createdPdus++;
    createdOutlets += outletRows.length;
  }

  console.log(
    `Fleet seed complete: added ${createdPdus} PDUs and ${createdOutlets} outlets.`
  );
}

main()
  .catch((err) => {
    console.error("Fleet seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
