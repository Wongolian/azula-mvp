import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { eq } from "drizzle-orm";
import { db, pdus, pool, snmpCredentials } from "../db";
import {
  authFromCredential,
  buildPollOids,
  buildProbeOids,
  executeLiveSnmpGet,
  getVendorProfile,
  MIB2_OIDS,
  parsePollValues,
  parseProbeValues,
} from "../lib/snmp";

const TARGET_IP = process.argv[2] ?? "192.168.1.133";
const OUT_PATH = resolve(
  process.cwd(),
  "tests/fixtures/apc-ap7900b.fixture.json"
);

async function main() {
  const [pdu] = await db
    .select()
    .from(pdus)
    .where(eq(pdus.ip, TARGET_IP))
    .limit(1);

  if (!pdu) {
    throw new Error(`No PDU found in database with IP ${TARGET_IP}`);
  }

  const [credential] = await db
    .select()
    .from(snmpCredentials)
    .where(eq(snmpCredentials.id, pdu.credentialId))
    .limit(1);

  if (!credential) {
    throw new Error(`No SNMP credential found for PDU ${pdu.name}`);
  }

  const auth = authFromCredential(credential);
  const profile = getVendorProfile(pdu.vendorOidProfile);

  const extraApcIdentOids = [
    MIB2_OIDS.sysObjectID,
    MIB2_OIDS.sysUpTime,
    "1.3.6.1.4.1.318.1.1.12.1.1.0", // rPDUIdentName
    "1.3.6.1.4.1.318.1.1.12.1.2.0", // rPDUIdentHardwareRev
    "1.3.6.1.4.1.318.1.1.12.1.3.0", // rPDUIdentFirmwareRev
  ];

  const outletCtlReadOids = Array.from(
    { length: pdu.outletCount },
    (_, i) => `${profile.outletControlBaseOid}.${i + 1}`
  );

  const allOids = Array.from(
    new Set([
      ...buildProbeOids(pdu.vendorOidProfile),
      ...extraApcIdentOids,
      ...buildPollOids(pdu.vendorOidProfile, pdu.outletCount),
      ...outletCtlReadOids,
    ])
  );

  console.log(`Capturing ${allOids.length} read-only OIDs from ${TARGET_IP} (${pdu.name})...`);
  const started = Date.now();
  const values = await executeLiveSnmpGet(TARGET_IP, auth, allOids);
  const latencyMs = Date.now() - started;

  const probe = parseProbeValues(TARGET_IP, pdu.vendorOidProfile, values, latencyMs);
  const poll = parsePollValues(
    TARGET_IP,
    pdu.vendorOidProfile,
    pdu.outletCount,
    values,
    probe,
    latencyMs
  );

  // Serialize OID -> { type, value } safely with serial redacted
  const serializedOids: Record<
    string,
    { type: "number" | "string" | "buffer-utf8"; value: number | string }
  > = {};

  for (const [oid, raw] of values.entries()) {
    const isSerial = oid === profile.serialOid;
    if (typeof raw === "number") {
      serializedOids[oid] = { type: "number", value: raw };
    } else if (Buffer.isBuffer(raw)) {
      serializedOids[oid] = {
        type: "buffer-utf8",
        value: isSerial ? "REDACTED-SERIAL" : raw.toString("utf8").replace(/\0+$/, ""),
      };
    } else {
      serializedOids[oid] = {
        type: "string",
        value: isSerial ? "REDACTED-SERIAL" : String(raw),
      };
    }
  }

  const fixture = {
    capturedAt: new Date().toISOString(),
    device: {
      vendorOidProfile: pdu.vendorOidProfile,
      outletCount: pdu.outletCount,
      model: probe.model,
      sysDescr: probe.sysDescr,
      sysName: probe.sysName,
      sysLocation: probe.sysLocation,
    },
    oids: serializedOids,
    expectedOutlets: poll.outlets,
  };

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(fixture, null, 2) + "\n", "utf8");

  console.log(`Captured ${Object.keys(serializedOids).length} OIDs in ${latencyMs}ms.`);
  console.log(`Model: ${probe.model ?? "N/A"} | Outlets: ${poll.outlets.length}`);
  console.log(`Saved fixture to ${OUT_PATH}`);
}

main()
  .catch((err) => {
    console.error("Capture failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
