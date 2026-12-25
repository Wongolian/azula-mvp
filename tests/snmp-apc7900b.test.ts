import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { formatMacDisplay, formatMacInput } from "../lib/mac";
import {
  compareSnmpProbeToModel,
  DEFAULT_OUTLET_MAC,
  findCatalogModel,
  formatDefaultOutletLabel,
  PDU_MODEL_CATALOG,
} from "../lib/pdu-models";
import { decryptSecret, encryptSecret } from "../lib/crypto";
import {
  authFromCredential,
  buildOutletSetCommand,
  buildPduRebootCommand,
  buildPollOids,
  buildProbeOids,
  detectProfileFromSysInfo,
  normalizeSnmpError,
  parsePollValues,
  parseProbeValues,
  snmpService,
  VENDOR_OID_PROFILES,
  type SnmpValueMap,
} from "../lib/snmp";
import { VENDOR_PROFILE_IDS } from "../lib/snmp-profiles";
import {
  createPduSchema,
  extractMacSearchHex,
  inlineSnmpConfigSchema,
  normalizeMacAddress,
  updateOutletMetadataSchema,
} from "../lib/validation";

interface CapturedFixture {
  capturedAt: string;
  device: {
    vendorOidProfile: string;
    outletCount: number;
    model: string;
    sysDescr: string;
    sysName: string;
    sysLocation: string;
  };
  oids: Record<
    string,
    { type: "number" | "string" | "buffer-utf8"; value: number | string }
  >;
  expectedOutlets: Array<{
    outletNumber: number;
    status: "ON" | "OFF" | "UNKNOWN";
    label?: string;
  }>;
}

function loadCapturedFixture(): { fixture: CapturedFixture; valueMap: SnmpValueMap } {
  const path = resolve(process.cwd(), "tests/fixtures/apc-ap7900b.fixture.json");
  const fixture = JSON.parse(readFileSync(path, "utf8")) as CapturedFixture;
  const valueMap: SnmpValueMap = new Map();

  for (const [oid, entry] of Object.entries(fixture.oids)) {
    if (entry.type === "buffer-utf8") {
      valueMap.set(oid, Buffer.from(String(entry.value), "utf8"));
    } else {
      valueMap.set(oid, entry.value);
    }
  }

  return { fixture, valueMap };
}

test("APC AP7900B fixture: parseProbeValues extracts model, sysName, and outletCount", () => {
  const { fixture, valueMap } = loadCapturedFixture();
  const probe = parseProbeValues("192.168.1.133", "apc", valueMap, 42);

  assert.equal(probe.mode, "live");
  assert.equal(probe.targetHost, "192.168.1.133");
  assert.equal(probe.model, fixture.device.model);
  assert.equal(probe.sysName, fixture.device.sysName);
  assert.equal(probe.sysLocation, fixture.device.sysLocation);
  assert.equal(probe.outletCount, 8);
  assert.equal(probe.serial, "REDACTED-SERIAL");
  assert.ok(probe.sysDescr?.includes("AP7900B"));
});

test("APC AP7900B fixture: parsePollValues parses all 8 outlets", () => {
  const { fixture, valueMap } = loadCapturedFixture();
  const probe = parseProbeValues("192.168.1.133", "apc", valueMap, 42);
  const poll = parsePollValues("192.168.1.133", "apc", 8, valueMap, probe, 84);

  assert.equal(poll.outlets.length, 8);
  assert.deepEqual(poll.outlets, fixture.expectedOutlets);
  for (let i = 0; i < 8; i++) {
    assert.equal(poll.outlets[i].outletNumber, i + 1);
    assert.equal(poll.outlets[i].label, `Outlet ${i + 1}`);
    assert.ok(poll.outlets[i].status === "ON" || poll.outlets[i].status === "OFF");
  }
});

test("APC AP7900B OID builders & stateful in-memory responder simulation", () => {
  const { valueMap } = loadCapturedFixture();

  const probeOids = buildProbeOids("apc");
  assert.ok(probeOids.includes("1.3.6.1.4.1.318.1.1.12.1.5.0"));
  assert.ok(probeOids.includes("1.3.6.1.4.1.318.1.1.12.3.1.3.0"));

  const pollOids = buildPollOids("apc", 8);
  assert.equal(pollOids.length, 16);

  // Simulate OFF -> ON -> REBOOT on outlet 3 against the captured OID map
  const offCmd = buildOutletSetCommand("apc", 3, "OFF");
  assert.equal(offCmd.oid, "1.3.6.1.4.1.318.1.1.12.3.3.1.1.4.3");
  assert.equal(offCmd.value, 2);
  assert.equal(offCmd.resultingStatus, "OFF");

  // Apply simulated state change to status OID
  valueMap.set("1.3.6.1.4.1.318.1.1.12.3.5.1.1.4.3", offCmd.value);
  const probe = parseProbeValues("192.168.1.133", "apc", valueMap, 10);
  const afterOff = parsePollValues("192.168.1.133", "apc", 8, valueMap, probe, 10);
  assert.equal(afterOff.outlets[2].status, "OFF");

  const onCmd = buildOutletSetCommand("apc", 3, "ON");
  assert.equal(onCmd.value, 1);
  assert.equal(onCmd.resultingStatus, "ON");

  valueMap.set("1.3.6.1.4.1.318.1.1.12.3.5.1.1.4.3", onCmd.value);
  const afterOn = parsePollValues("192.168.1.133", "apc", 8, valueMap, probe, 10);
  assert.equal(afterOn.outlets[2].status, "ON");

  const rebootCmd = buildOutletSetCommand("apc", 3, "REBOOT");
  assert.equal(rebootCmd.value, 3);
  assert.equal(rebootCmd.resultingStatus, "ON");

  const pduRebootCmd = buildPduRebootCommand("apc");
  assert.equal(pduRebootCmd.oid, "1.3.6.1.4.1.318.1.1.12.3.1.1.0");
  assert.equal(pduRebootCmd.value, 3);
});

test("normalizeSnmpError translates OpenSSL 0308010C legacy cipher errors", () => {
  const err = normalizeSnmpError(
    new Error("error:0308010C:digital envelope routines::unsupported")
  );
  assert.match(err.message, /--openssl-legacy-provider/);
  assert.match(err.message, /DES/);
});

test("AES-256-GCM crypto round-trip and validation schema enforcement", () => {
  process.env.SNMP_MASTER_KEY =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

  const encrypted = encryptSecret("apc-testing-secret");
  assert.equal(encrypted.split(":").length, 3);
  assert.equal(decryptSecret(encrypted), "apc-testing-secret");

  const valid = updateOutletMetadataSchema.safeParse({
    label: "Core Switch",
    connectedDeviceName: "sw-01",
    connectedMac: "AA-BB-CC-DD-EE-FF",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.connectedMac, "aa:bb:cc:dd:ee:ff");
  }

  // Must reject forbidden privilege-escalation fields
  const forbidden = updateOutletMetadataSchema.safeParse({
    label: "Core Switch",
    userId: "evil",
    role: "pdu_power",
  });
  assert.equal(forbidden.success, false);
});

test("detectProfileFromSysInfo maps fleet manufacturers and MIBs accurately", () => {
  assert.equal(
    detectProfileFromSysInfo(
      "1.3.6.1.4.1.318.1.3.4.8",
      "APC Web/SNMP Management Card MN:AP7900B"
    ),
    "apc"
  );
  assert.equal(
    detectProfileFromSysInfo(
      "1.3.6.1.4.1.318.1.3.4.5",
      "APC Web/SNMP Management Card MN:APDU9953"
    ),
    "apc_rpdu2"
  );
  assert.equal(
    detectProfileFromSysInfo("1.3.6.1.4.1.850.1.1.1", "Tripp Lite PDUMH15NET2LX"),
    "tripplite_lx"
  );
  assert.equal(
    detectProfileFromSysInfo("1.3.6.1.4.1.1718.4.1", "Server Technology PRO3X"),
    "servertech_sentry4"
  );
  assert.equal(
    detectProfileFromSysInfo("1.3.6.1.4.1.1718.3.1", "Server Technology C2WG36TE"),
    "servertech_sentry3"
  );
  assert.equal(
    detectProfileFromSysInfo("1.3.6.1.4.1.30932.1.10", "Chatsworth eConnect"),
    "chatsworth"
  );
  assert.equal(
    detectProfileFromSysInfo("1.3.6.1.4.1.3808.1.1.3", "CyberPower PDU 41003"),
    "cyberpower"
  );
  assert.equal(
    detectProfileFromSysInfo("1.3.6.1.4.1.45740.1.2", "Digital Loggers LPC9"),
    "dli"
  );
  assert.equal(
    detectProfileFromSysInfo("1.3.6.1.4.1.51053.1", "ENCONNEX ECX-SV1120040-N"),
    "enconnex"
  );
  assert.equal(
    detectProfileFromSysInfo("1.3.6.1.4.1.21695.1", "InfraPower PPS-02-S"),
    "infrapower"
  );
  assert.equal(
    detectProfileFromSysInfo("1.3.6.1.4.1.19536.10.1", "Panduit G5 PDU"),
    "panduit"
  );
  assert.ok(Object.keys(VENDOR_OID_PROFILES).length === 13);
});

test("inlineSnmpConfigSchema validates v2c community and v3 defaults (authPriv/SHA/DES)", () => {
  const v2 = inlineSnmpConfigSchema.safeParse({
    snmpVersion: "v2c",
    community: "private-pdu",
  });
  assert.equal(v2.success, true);

  const v3Defaults = inlineSnmpConfigSchema.safeParse({
    snmpVersion: "v3",
    username: "testing",
    authPassword: "auth-secret",
    privPassword: "priv-secret",
  });
  assert.equal(v3Defaults.success, true);
  if (v3Defaults.success && v3Defaults.data.snmpVersion === "v3") {
    assert.equal(v3Defaults.data.securityLevel, "authPriv");
    assert.equal(v3Defaults.data.authProtocol, "SHA");
    assert.equal(v3Defaults.data.privProtocol, "DES");
  }

  const v3MissingPriv = inlineSnmpConfigSchema.safeParse({
    snmpVersion: "v3",
    username: "testing",
    authPassword: "auth-secret",
  });
  assert.equal(v3MissingPriv.success, false);
});

test("PDU_MODEL_CATALOG & compareSnmpProbeToModel verify AP7900B fixture and catch mismatches", () => {
  assert.equal(PDU_MODEL_CATALOG.length, 17);
  const ap7900b = findCatalogModel("AP7900B");
  assert.ok(ap7900b);
  assert.equal(ap7900b.outletCount, 8);
  assert.equal(ap7900b.vendorOidProfile, "apc");

  const { valueMap } = loadCapturedFixture();
  const probe = parseProbeValues("192.168.1.133", "apc", valueMap, 25);

  const matchResult = compareSnmpProbeToModel(ap7900b, probe);
  assert.equal(matchResult.matched, true);
  assert.equal(matchResult.detectedModel, "AP7900B");

  const cyber = findCatalogModel("PDU 41003");
  assert.ok(cyber);
  const mismatchResult = compareSnmpProbeToModel(cyber, probe);
  assert.equal(mismatchResult.matched, false);
  assert.equal(mismatchResult.detectedModel, "AP7900B");
  assert.equal(mismatchResult.detectedProfile, "apc");
});

test("formatDefaultOutletLabel and DEFAULT_OUTLET_MAC follow onboarding convention", () => {
  assert.equal(formatDefaultOutletLabel("EAV-PDU-1111111", 1), "EAV-PDU-1111111-01");
  assert.equal(formatDefaultOutletLabel("EAV-PDU-1111111", 8), "EAV-PDU-1111111-08");
  assert.equal(formatDefaultOutletLabel("EAV-PDU-1111111", 12), "EAV-PDU-1111111-12");
  assert.equal(DEFAULT_OUTLET_MAC, "11:22:33:44:55:66");
});

test("extractMacSearchHex and normalizeMacAddress handle bare, colon, dash, and dot MAC formats", () => {
  assert.equal(extractMacSearchHex("112233445566"), "112233445566");
  assert.equal(extractMacSearchHex("11:22:33:44:55:66"), "112233445566");
  assert.equal(extractMacSearchHex("11-22-33-44-55-66"), "112233445566");
  assert.equal(extractMacSearchHex("1122.3344.5566"), "112233445566");
  assert.equal(extractMacSearchHex("44-55-66"), "445566");
  assert.equal(extractMacSearchHex("EAV-PDU-1111111"), null);

  assert.equal(normalizeMacAddress("112233445566"), "11:22:33:44:55:66");
  assert.equal(normalizeMacAddress("11-22-33-44-55-66"), "11:22:33:44:55:66");
  assert.equal(normalizeMacAddress("1122.3344.5566"), "11:22:33:44:55:66");
});

test("formatMacDisplay & formatMacInput auto-format with dashes and createPduSchema enforces required fields", () => {
  assert.equal(formatMacDisplay("11:22:33:44:55:66"), "11-22-33-44-55-66");
  assert.equal(formatMacDisplay("112233445566"), "11-22-33-44-55-66");
  assert.equal(formatMacDisplay(null), "");
  assert.equal(formatMacInput("112233445566"), "11-22-33-44-55-66");
  assert.equal(formatMacInput("11:22:3"), "11-22-3");

  const missingHostAndMac = createPduSchema.safeParse({
    name: "Test",
    model: "AP7900B",
    snmp: { snmpVersion: "v2c", community: "public" },
  });
  assert.equal(missingHostAndMac.success, false);

  const valid = createPduSchema.safeParse({
    name: "EAV-PDU-1111111",
    fqdn: "EAV-PDU-1111111",
    macAddress: "11-22-33-44-55-66",
    model: "AP7900B",
    snmp: { snmpVersion: "v2c", community: "public" },
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.macAddress, "11:22:33:44:55:66");
  }
});

test("PDU_MODEL_CATALOG: all 17 models map to valid OID profiles and outlet counts", () => {
  assert.equal(PDU_MODEL_CATALOG.length, 17);
  for (const spec of PDU_MODEL_CATALOG) {
    assert.ok(spec.outletCount >= 1 && spec.outletCount <= 128);
    assert.ok(spec.vendorOidProfile in VENDOR_OID_PROFILES);
    assert.deepEqual(findCatalogModel(spec.model.toLowerCase()), spec);
  }
  assert.equal(findCatalogModel(null), null);
  assert.equal(findCatalogModel("  "), null);
  assert.equal(findCatalogModel("NON-EXISTENT-MODEL"), null);
});

test("compareSnmpProbeToModel handles missing optional fields and outlet count mismatches", () => {
  const ap7900b = findCatalogModel("AP7900B")!;

  // Missing optional fields still match if sysDescr/profile aligns
  const minimalMatch = compareSnmpProbeToModel(ap7900b, {
    model: null,
    sysObjectId: "1.3.6.1.4.1.318.1.3.4.8",
    sysDescr: "APC Web/SNMP Management Card",
    outletCount: null,
  });
  assert.equal(minimalMatch.matched, true);

  // Wrong outlet count triggers mismatch
  const wrongOutlets = compareSnmpProbeToModel(ap7900b, {
    model: "AP7900B",
    sysObjectId: "1.3.6.1.4.1.318.1.3.4.8",
    sysDescr: "APC Web/SNMP Management Card",
    outletCount: 24,
  });
  assert.equal(wrongOutlets.matched, false);
  assert.match(wrongOutlets.reason ?? "", /24 outlets/);
});

test("buildOutletSetCommand & buildPduRebootCommand work across all 13 vendor profiles", () => {
  for (const profileId of VENDOR_PROFILE_IDS) {
    const onCmd = buildOutletSetCommand(profileId, 5, "ON");
    const offCmd = buildOutletSetCommand(profileId, 5, "OFF");
    const rebootCmd = buildOutletSetCommand(profileId, 5, "REBOOT");
    const pduCmd = buildPduRebootCommand(profileId);

    assert.ok(onCmd.oid.endsWith(".5"));
    assert.equal(onCmd.resultingStatus, "ON");
    assert.equal(offCmd.resultingStatus, "OFF");
    assert.equal(rebootCmd.resultingStatus, "ON");
    assert.ok(pduCmd.oid.length > 5);
  }
});

test("parsePollValues handles missing OIDs, null-padded buffers, and vendor OFF values", () => {
  const trippProfile = VENDOR_OID_PROFILES.tripplite_lx;
  const map: SnmpValueMap = new Map<string, number | string | Buffer>([
    [`${trippProfile.outletStatusBaseOid}.1`, trippProfile.statusValues.OFF],
    [`${trippProfile.outletNameBaseOid}.1`, Buffer.from("Port 1\0\0", "utf8")],
    // Outlet 2 intentionally missing -> UNKNOWN
  ]);
  const probe = parseProbeValues("10.0.0.5", "tripplite_lx", map, 10);
  const poll = parsePollValues("10.0.0.5", "tripplite_lx", 2, map, probe, 12);

  assert.equal(poll.outlets[0].status, "OFF");
  assert.equal(poll.outlets[0].label, "Port 1");
  assert.equal(poll.outlets[1].status, "UNKNOWN");
  assert.equal(poll.outlets[1].label, undefined);
});

test("authFromCredential decrypts v2c community and v3 authPriv credentials", () => {
  const prevKey = process.env.SNMP_MASTER_KEY;
  process.env.SNMP_MASTER_KEY =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

  try {
    const v2Auth = authFromCredential({
      id: "c1",
      profileName: "p-v2",
      snmpVersion: "v2c",
      communityCiphertext: encryptSecret("private-comm"),
      username: "",
      securityLevel: "noAuthNoPriv",
      authProtocol: null,
      authCiphertext: null,
      privProtocol: null,
      privCiphertext: null,
      keyVersion: 1,
      createdAt: new Date(),
    });
    assert.equal(v2Auth.snmpVersion, "v2c");
    if (v2Auth.snmpVersion === "v2c") {
      assert.equal(v2Auth.community, "private-comm");
    }

    const v3Auth = authFromCredential({
      id: "c2",
      profileName: "p-v3",
      snmpVersion: "v3",
      communityCiphertext: null,
      username: "apc_user",
      securityLevel: "authPriv",
      authProtocol: "SHA",
      authCiphertext: encryptSecret("auth-pass"),
      privProtocol: "DES",
      privCiphertext: encryptSecret("priv-pass"),
      keyVersion: 1,
      createdAt: new Date(),
    });
    assert.equal(v3Auth.snmpVersion, "v3");
    if (v3Auth.snmpVersion === "v3") {
      assert.equal(v3Auth.username, "apc_user");
      assert.equal(v3Auth.authKey, "auth-pass");
      assert.equal(v3Auth.privKey, "priv-pass");
    }
  } finally {
    if (prevKey === undefined) delete process.env.SNMP_MASTER_KEY;
    else process.env.SNMP_MASTER_KEY = prevKey;
  }
});

test("snmpService mock mode executes setOutletPower, rebootPdu, probePdu, and pollPduOutlets", async () => {
  const prevMode = process.env.SNMP_MODE;
  process.env.SNMP_MODE = "mock";
  try {
    const pdu = {
      id: "p1",
      name: "Mock PDU",
      fqdn: "mock-pdu.local",
      ip: "10.0.0.99",
      macAddress: "02:aa:00:00:00:01",
      location: "Lab",
      outletCount: 4,
      vendorOidProfile: "apc",
      model: "AP7900B",
      tags: [],
      credentialId: "c1",
      isOnline: true,
      lastPolledAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const cred = {
      id: "c1",
      profileName: "mock",
      snmpVersion: "v3",
      communityCiphertext: null,
      username: "u",
      securityLevel: "noAuthNoPriv",
      authProtocol: null,
      authCiphertext: null,
      privProtocol: null,
      privCiphertext: null,
      keyVersion: 1,
      createdAt: new Date(),
    };

    const setRes = await snmpService.setOutletPower(pdu, cred, 2, "OFF");
    assert.equal(setRes.mode, "mock");
    assert.equal(setRes.resultingStatus, "OFF");

    const rebootRes = await snmpService.rebootPdu(pdu, cred);
    assert.equal(rebootRes.action, "PDU_REBOOT");

    const probeRes = await snmpService.probePdu("10.0.0.99", "apc", cred, false);
    assert.equal(probeRes.mode, "mock");

    const pollRes = await snmpService.pollPduOutlets(pdu, cred);
    assert.equal(pollRes.outlets.length, 4);
  } finally {
    if (prevMode === undefined) delete process.env.SNMP_MODE;
    else process.env.SNMP_MODE = prevMode;
  }
});
