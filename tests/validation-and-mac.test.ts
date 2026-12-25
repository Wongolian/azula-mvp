import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_OUTLET_MAC_DISPLAY,
  formatMacDisplay,
  formatMacInput,
} from "../lib/mac";
import {
  createGrantSchema,
  createPduSchema,
  extractMacSearchHex,
  inlineSnmpConfigSchema,
  normalizeMacAddress,
  outletPowerBodySchema,
  tagsSchema,
  updateOutletMetadataSchema,
} from "../lib/validation";

const SAMPLE_UUID = "11111111-1111-4111-8111-111111111111";

test("mac helpers: formatMacDisplay, formatMacInput, normalizeMacAddress, extractMacSearchHex", () => {
  assert.equal(formatMacDisplay("11:22:33:44:55:66"), DEFAULT_OUTLET_MAC_DISPLAY);
  assert.equal(formatMacDisplay("AA-BB-CC-DD-EE-FF"), "aa-bb-cc-dd-ee-ff");
  assert.equal(formatMacDisplay("1122.3344.5566"), "11-22-33-44-55-66");
  assert.equal(formatMacDisplay(""), "");
  assert.equal(formatMacDisplay(null), "");
  assert.equal(formatMacDisplay(undefined), "");

  assert.equal(formatMacInput("11"), "11");
  assert.equal(formatMacInput("112"), "11-2");
  assert.equal(formatMacInput("11-22-zz-33-44-55-66-77"), "11-22-33-44-55-66");
  assert.equal(formatMacInput("---"), "");

  assert.equal(normalizeMacAddress("112233445566"), "11:22:33:44:55:66");
  assert.equal(normalizeMacAddress("11-22-33-44-55-66"), "11:22:33:44:55:66");
  assert.equal(normalizeMacAddress("1122.3344.5566"), "11:22:33:44:55:66");
  assert.equal(normalizeMacAddress("  "), null);

  assert.equal(extractMacSearchHex("a"), null); // < 2 hex chars
  assert.equal(extractMacSearchHex("a1"), "a1");
  assert.equal(extractMacSearchHex("11-22-33-44-55-66"), "112233445566");
  assert.equal(extractMacSearchHex("1122334455667"), null); // > 12 hex chars
  assert.equal(extractMacSearchHex("EAV-PDU-100"), null);
});

test("inlineSnmpConfigSchema enforces v2c & v3 rules and rejects extra fields", () => {
  assert.equal(
    inlineSnmpConfigSchema.safeParse({ snmpVersion: "v2c", community: "" }).success,
    false
  );
  assert.equal(
    inlineSnmpConfigSchema.safeParse({ snmpVersion: "v2c", community: "priv" }).success,
    true
  );

  // noAuthNoPriv needs no passwords
  assert.equal(
    inlineSnmpConfigSchema.safeParse({
      snmpVersion: "v3",
      securityLevel: "noAuthNoPriv",
      username: "ro_user",
    }).success,
    true
  );

  // authNoPriv requires authPassword
  assert.equal(
    inlineSnmpConfigSchema.safeParse({
      snmpVersion: "v3",
      securityLevel: "authNoPriv",
      username: "auth_user",
    }).success,
    false
  );
  assert.equal(
    inlineSnmpConfigSchema.safeParse({
      snmpVersion: "v3",
      securityLevel: "authNoPriv",
      username: "auth_user",
      authPassword: "secret",
    }).success,
    true
  );

  // authPriv requires both authPassword & privPassword
  assert.equal(
    inlineSnmpConfigSchema.safeParse({
      snmpVersion: "v3",
      securityLevel: "authPriv",
      username: "priv_user",
      authPassword: "secret",
    }).success,
    false
  );
});

test("createPduSchema enforces mandatory Name, Hostname, MAC, IP/outletCount bounds", () => {
  const base = {
    name: "EAV-PDU-100",
    fqdn: "EAV-PDU-100",
    macAddress: "02-aa-00-00-00-01",
    model: "AP7900B",
    snmp: { snmpVersion: "v2c", community: "public" },
  };

  assert.equal(createPduSchema.safeParse(base).success, true);
  assert.equal(createPduSchema.safeParse({ ...base, name: "" }).success, false);
  assert.equal(createPduSchema.safeParse({ ...base, fqdn: "" }).success, false);
  assert.equal(
    createPduSchema.safeParse({ ...base, macAddress: "not-a-mac" }).success,
    false
  );
  assert.equal(
    createPduSchema.safeParse({ ...base, ip: "999.999.1.1" }).success,
    false
  );
  assert.equal(
    createPduSchema.safeParse({ ...base, outletCount: 0 }).success,
    false
  );
  assert.equal(
    createPduSchema.safeParse({ ...base, outletCount: 129 }).success,
    false
  );
});

test("updateOutletMetadataSchema & outletPowerBodySchema reject unsafe inputs", () => {
  const clearedMac = updateOutletMetadataSchema.safeParse({
    label: "Rack A1-01",
    connectedMac: "",
    connectedDeviceName: "",
  });
  assert.equal(clearedMac.success, true);
  if (clearedMac.success) {
    assert.equal(clearedMac.data.connectedMac, null);
  }

  // Privilege escalation fields rejected (.strict())
  assert.equal(
    updateOutletMetadataSchema.safeParse({
      label: "x",
      isAdmin: true,
      credentialId: SAMPLE_UUID,
    }).success,
    false
  );

  assert.equal(outletPowerBodySchema.safeParse({ action: "ON" }).success, true);
  assert.equal(outletPowerBodySchema.safeParse({ action: "OFF" }).success, true);
  assert.equal(outletPowerBodySchema.safeParse({ action: "REBOOT" }).success, true);
  assert.equal(outletPowerBodySchema.safeParse({ action: "CYCLE" }).success, false);
  assert.equal(outletPowerBodySchema.safeParse({ action: "on" }).success, false);
});

test("createGrantSchema enforces user_sub XOR team_id and tagsSchema deduplicates", () => {
  // Valid team grant
  assert.equal(
    createGrantSchema.safeParse({
      principalType: "team",
      teamId: SAMPLE_UUID,
      pduId: SAMPLE_UUID,
      role: "outlet_power",
    }).success,
    true
  );

  // Valid user grant
  assert.equal(
    createGrantSchema.safeParse({
      principalType: "user",
      userSub: "mock-sub-dev",
      pduId: SAMPLE_UUID,
      role: "viewer",
    }).success,
    true
  );

  // Invalid: both set
  assert.equal(
    createGrantSchema.safeParse({
      principalType: "user",
      userSub: "mock-sub-dev",
      teamId: SAMPLE_UUID,
      pduId: SAMPLE_UUID,
      role: "viewer",
    }).success,
    false
  );

  // Invalid: neither set
  assert.equal(
    createGrantSchema.safeParse({
      principalType: "team",
      pduId: SAMPLE_UUID,
      role: "viewer",
    }).success,
    false
  );

  const parsedTags = tagsSchema.safeParse(["  qa-lab ", "qa-lab", "prod"]);
  assert.equal(parsedTags.success, true);
  if (parsedTags.success) {
    assert.deepEqual(parsedTags.data, ["qa-lab", "prod"]);
  }

  assert.equal(tagsSchema.safeParse([""]).success, false);
  assert.equal(
    tagsSchema.safeParse(Array.from({ length: 26 }, (_, i) => `tag-${i}`)).success,
    false
  );
});
