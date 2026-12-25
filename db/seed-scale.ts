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

const TARGET_TOTAL_OUTLETS = 4050;

const APC_AND_TRIPPLITE_MODELS = [
  "AP8932",
  "AP8962",
  "APDU9953",
  "PDUMVR30HVNETLX",
  "AP7900B",
  "PDU15NETLX",
  "PDUMH15NET2LX",
] as const;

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
  const existingPdus = await db
    .select({
      fqdn: pdus.fqdn,
      macAddress: pdus.macAddress,
      ip: pdus.ip,
    })
    .from(pdus);

  const existingOutlets = await db
    .select({ connectedMac: outlets.connectedMac })
    .from(outlets);

  console.log(
    `Current Neon inventory: ${existingPdus.length} PDUs, ${existingOutlets.length} outlets.`
  );

  if (existingOutlets.length >= TARGET_TOTAL_OUTLETS) {
    console.log(
      `Already at ${existingOutlets.length} outlets (>= ${TARGET_TOTAL_OUTLETS}). Nothing to add.`
    );
    return;
  }

  const usedHostnames = new Set(
    existingPdus.map((p) => p.fqdn?.toLowerCase()).filter(Boolean)
  );
  const usedIps = new Set(existingPdus.map((p) => p.ip).filter(Boolean));
  const usedMacs = new Set(
    existingPdus.map((p) => p.macAddress?.toLowerCase()).filter(Boolean)
  );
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

  let totalOutlets = existingOutlets.length;
  let seq = 1;
  let pduMacSeq = 50_000;
  let outletMacSeq = 100_000;
  let createdPdus = 0;
  let createdOutlets = 0;

  while (totalOutlets < TARGET_TOTAL_OUTLETS) {
    const modelName =
      APC_AND_TRIPPLITE_MODELS[seq % APC_AND_TRIPPLITE_MODELS.length];
    const spec = findCatalogModel(modelName);
    if (!spec) {
      seq++;
      continue;
    }

    const site = seq % 2 === 0 ? "EAV" : "EAC";
    let hostname =
      seq % 3 === 0
        ? `${site}-${300 + seq}-${(seq % 6) + 1}-${String(10 + (seq % 89)).padStart(2, "0")}`
        : `${site}-PDU-${String(3000000 + seq * 193).padStart(7, "0")}`;

    while (usedHostnames.has(hostname.toLowerCase())) {
      seq++;
      hostname = `${site}-PDU-${String(3000000 + seq * 193).padStart(7, "0")}`;
    }
    usedHostnames.add(hostname.toLowerCase());

    let pduMac = deterministicMac(0xac, pduMacSeq++);
    while (usedMacs.has(pduMac)) {
      pduMac = deterministicMac(0xac, pduMacSeq++);
    }
    usedMacs.add(pduMac);

    const octet2 = 30 + (Math.floor(seq / 200) % 40);
    const octet3 = (seq % 200) + 1;
    const octet4 = 10 + ((seq * 7) % 230);
    const ip = `10.${octet2}.${octet3}.${octet4}`;
    if (usedIps.has(ip)) {
      seq++;
      continue;
    }
    usedIps.add(ip);

    const location =
      site === "EAV"
        ? `EA Vancouver - Rack ${String.fromCharCode(65 + (seq % 12))}${(seq % 16) + 1}`
        : `EA Central - Lab ${String.fromCharCode(65 + (seq % 10))}${(seq % 12) + 1}`;
    const tags = TAG_POOLS[seq % TAG_POOLS.length];
    const isOnline = seq % 20 !== 19;

    const [cred] = await db
      .insert(snmpCredentials)
      .values({
        profileName: `scale-${hostname.toLowerCase()}`,
        snmpVersion: "v3",
        username: "azula_fleet_v3",
        securityLevel: "authPriv",
        authProtocol: "SHA",
        authCiphertext: encryptSecret(`scale-auth-${seq}`),
        privProtocol: "DES",
        privCiphertext: encryptSecret(`scale-priv-${seq}`),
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
      const seed = (seq * 131 + n * 17) % 100;
      const isSpare = seed >= 80;
      const deviceType = DEVICE_TYPES[(seq + n) % DEVICE_TYPES.length];
      const deviceNum = String(((seq * 7 + n) % 89) + 10);

      let connectedMac = DEFAULT_OUTLET_MAC;
      let connectedDeviceName = "";
      if (!isSpare) {
        let candidate = deterministicMac(0xbc, outletMacSeq++);
        while (usedMacs.has(candidate)) {
          candidate = deterministicMac(0xbc, outletMacSeq++);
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

    if (netopsTeam) {
      await db.insert(accessGrants).values({
        principalType: "team",
        teamId: netopsTeam.id,
        pduId: pdu.id,
        role: seq % 2 === 0 ? "pdu_power" : "outlet_power",
      });
    }

    createdPdus++;
    createdOutlets += outletRows.length;
    totalOutlets += outletRows.length;
    seq++;

    if (createdPdus % 25 === 0) {
      console.log(
        `Progress: +${createdPdus} PDUs (+${createdOutlets} outlets, total ${totalOutlets})...`
      );
    }
  }

  console.log(
    `Scale seed complete: added ${createdPdus} APC/Tripp Lite PDUs and ${createdOutlets} outlets. Total outlets in DB: ${totalOutlets}.`
  );
}

main()
  .catch((err) => {
    console.error("Scale seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
