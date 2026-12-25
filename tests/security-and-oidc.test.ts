import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { AuthzError } from "../lib/authz";
import {
  decryptSessionPayload,
  encryptSessionPayload,
  generatePkcePair,
  normalizeGroupsClaim,
} from "../lib/pocket-id";
import {
  assertSafeSnmpTarget,
  assertUuid,
  enforceRateLimit,
  escapeLikePattern,
} from "../lib/security";
import { isTestSimulatedPdu, snmpService } from "../lib/snmp";
import { updatePduSchema } from "../lib/validation";

test("security: escapeLikePattern escapes %, _, and \\ and clamps length", () => {
  assert.equal(escapeLikePattern("  apc_7900%\\test  "), "apc\\_7900\\%\\\\test");
  assert.equal(escapeLikePattern("a".repeat(200), 12).length, 12);
});

test("security: assertUuid accepts valid UUIDs and throws 400 on invalid IDs", () => {
  const valid = "11111111-2222-3333-4444-555555555555";
  assert.equal(assertUuid(valid, "PDU"), valid);

  assert.throws(
    () => assertUuid("not-a-uuid", "PDU"),
    (err: unknown) => err instanceof AuthzError && err.status === 400
  );
});

test("security: assertSafeSnmpTarget blocks loopback and cloud metadata targets", () => {
  assert.doesNotThrow(() => assertSafeSnmpTarget("192.168.1.133"));
  assert.doesNotThrow(() => assertSafeSnmpTarget("10.0.5.20"));
  assert.doesNotThrow(() => assertSafeSnmpTarget("eav-pdu-01.corp.local"));

  for (const blocked of [
    "127.0.0.1",
    "localhost",
    "sub.localhost",
    "::1",
    "0.0.0.0",
    "169.254.169.254",
    "fe80::1",
    "metadata.google.internal",
  ]) {
    assert.throws(
      () => assertSafeSnmpTarget(blocked),
      (err: unknown) => err instanceof AuthzError && err.status === 400
    );
  }
});

test("security: enforceRateLimit allows up to limit and throws 429 afterwards", () => {
  const key = `test-rate-${Date.now()}-${Math.random()}`;
  enforceRateLimit(key, 2, 60_000);
  enforceRateLimit(key, 2, 60_000);
  assert.throws(
    () => enforceRateLimit(key, 2, 60_000),
    (err: unknown) => err instanceof AuthzError && err.status === 429
  );
});

test("oidc: encryptSessionPayload & decryptSessionPayload round-trip and reject tampering", () => {
  const secret = "super-secret-auth-key-for-testing-only";
  const payload = {
    userId: "sub-123",
    email: "manager@azula.local",
    name: "Manager",
    groups: ["azula-admins", "netops"],
    exp: Date.now() + 60_000,
  };

  const token = encryptSessionPayload(payload, secret);
  assert.deepEqual(decryptSessionPayload(token, secret), payload);
  assert.equal(decryptSessionPayload(token, "wrong-secret-key-for-testing"), null);

  const parts = token.split(".");
  parts[2] = `${parts[2]}x`;
  assert.equal(decryptSessionPayload(parts.join("."), secret), null);
});

test("oidc: generatePkcePair produces valid S256 code_challenge", () => {
  const { codeVerifier, codeChallenge } = generatePkcePair();
  assert.ok(codeVerifier.length >= 43);
  const expected = createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
  assert.equal(codeChallenge, expected);
});

test("oidc: normalizeGroupsClaim handles arrays and delimited strings", () => {
  assert.deepEqual(normalizeGroupsClaim([" admins ", "netops", ""]), [
    "admins",
    "netops",
  ]);
  assert.deepEqual(normalizeGroupsClaim("admins, netops  lab"), [
    "admins",
    "netops",
    "lab",
  ]);
  assert.deepEqual(normalizeGroupsClaim(null), []);
});

test("validation: optionalIpSchema validates IPv4 and IPv6 strictly using node:net isIP", () => {
  assert.equal(updatePduSchema.safeParse({ ip: "192.168.1.133" }).success, true);
  assert.equal(updatePduSchema.safeParse({ ip: "2001:db8::1" }).success, true);
  assert.equal(updatePduSchema.safeParse({ ip: "foo:bar" }).success, false);
  assert.equal(updatePduSchema.safeParse({ ip: "999.1.1.1" }).success, false);
});

test("snmp: isTestSimulatedPdu detects Test tag case-insensitively", () => {
  assert.equal(isTestSimulatedPdu({ tags: ["Test", "demo"] }), true);
  assert.equal(isTestSimulatedPdu({ tags: ["test"] }), true);
  assert.equal(isTestSimulatedPdu({ tags: ["prod", "ea-vancouver"] }), false);
  assert.equal(isTestSimulatedPdu({ tags: [] }), false);
});

test("snmp: Test-tagged PDU simulates success, warning (#7), and error (#8)", async () => {
  const testPdu = {
    id: "11111111-1111-1111-1111-111111111111",
    name: "EAV-TEST-APC-01",
    fqdn: "EAV-TEST-APC-01",
    ip: "10.99.1.11",
    macAddress: "02:de:00:00:01:01",
    location: "Demo",
    outletCount: 8,
    vendorOidProfile: "apc",
    model: "AP7900B",
    tags: ["Test"],
    credentialId: "22222222-2222-2222-2222-222222222222",
    isOnline: true,
    lastPolledAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const cred = {
    id: "22222222-2222-2222-2222-222222222222",
    profileName: "test-demo",
    snmpVersion: "v3",
    communityCiphertext: null,
    username: "demo",
    securityLevel: "noAuthNoPriv",
    authProtocol: null,
    authCiphertext: null,
    privProtocol: null,
    privCiphertext: null,
    keyVersion: 1,
    createdAt: new Date(),
  };

  const okRes = await snmpService.setOutletPower(testPdu, cred, 1, "ON");
  assert.equal(okRes.resultingStatus, "ON");
  assert.equal(okRes.warning, undefined);

  const warnRes = await snmpService.setOutletPower(testPdu, cred, 7, "OFF");
  assert.equal(warnRes.resultingStatus, "OFF");
  assert.ok(warnRes.warning && warnRes.warning.length > 0);

  await assert.rejects(
    () => snmpService.setOutletPower(testPdu, cred, 8, "OFF"),
    /hardware-locked|rejected/i
  );
});
