import assert from "node:assert/strict";
import test from "node:test";
import type { Pdu, SnmpCredential } from "../db";
import { sanitizeCsvCell, toCsv } from "../lib/csv";
import {
  AuthzError,
  ROLE_RANK,
  type AccessRole,
} from "../lib/authz";
import {
  buildBulkDeniedResult,
  evaluateOutletBulkAccess,
  summarizeBulkResults,
} from "../lib/bulk-power";
import {
  applyOutletUpdateIfSelected,
  syncBulkSelectionMap,
} from "../components/dashboard/types";
import {
  sanitizeAuditDetails,
  sanitizeAuditErrorMessage,
} from "../lib/audit";
import {
  computeOutletDistribution,
  findOutletPageIndex,
  formatAuditActionLabel,
  getAuditOutcomeMeta,
  getOutletStatusMeta,
  getPduOnlineMeta,
  isNestedInteractiveEvent,
  isSystemAuditAction,
  SYSTEM_AUDIT_ACTIONS,
} from "../lib/ui-helpers";
import {
  parseDateQueryParam,
  parseIntQueryParam,
  parseJsonBody,
} from "../lib/security";
import {
  assertLiveSnmpAllowed,
  executeLiveSnmpGet,
  getSnmpMode,
  isVercelRuntime,
  runSnmpDiscover,
  runSnmpProbe,
  sanitizeSnmpText,
  snmpService,
} from "../lib/snmp";
import { createPduSchema, tagsSchema, updatePduSchema } from "../lib/validation";

const MOCK_PDU: Pdu = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Test-APC-Lab",
  fqdn: "test-apc-lab.local",
  ip: "10.20.30.40",
  macAddress: "11:22:33:44:55:66",
  location: "Lab Rack 1",
  outletCount: 8,
  vendorOidProfile: "apc",
  model: "AP7900B",
  tags: ["Test", "lab"],
  credentialId: "00000000-0000-4000-8000-000000000002",
  isOnline: true,
  lastPolledAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const MOCK_CRED: SnmpCredential = {
  id: "00000000-0000-4000-8000-000000000002",
  profileName: "mock-cred",
  snmpVersion: "v2c",
  communityCiphertext: null,
  username: "",
  securityLevel: "noAuthNoPriv",
  authProtocol: null,
  authCiphertext: null,
  privProtocol: null,
  privCiphertext: null,
  keyVersion: 1,
  createdAt: new Date(),
};

test("snmp: Vercel runtime forces mock mode even when SNMP_MODE=live", async () => {
  const prevVercel = process.env.VERCEL;
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevMode = process.env.SNMP_MODE;

  try {
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "production";
    process.env.SNMP_MODE = "live";

    assert.equal(isVercelRuntime(), true);
    assert.equal(getSnmpMode(), "mock");
    assert.throws(() => assertLiveSnmpAllowed(), /Vercel demo environment/);

    await assert.rejects(
      () =>
        executeLiveSnmpGet(
          "10.20.30.40",
          { snmpVersion: "v2c", community: "public" },
          ["1.3.6.1.2.1.1.1.0"]
        ),
      /Vercel demo environment/
    );

    const probe = await runSnmpProbe("10.20.30.40", "apc", {
      snmpVersion: "v2c",
      community: "public",
    });
    assert.equal(probe.mode, "mock");

    const disc = await runSnmpDiscover("10.20.30.40", {
      snmpVersion: "v2c",
      community: "public",
    });
    assert.equal(disc.mode, "mock");
    assert.match(disc.sysDescr ?? "", /no physical device contacted/i);
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercelEnv;
    if (prevMode === undefined) delete process.env.SNMP_MODE;
    else process.env.SNMP_MODE = prevMode;
  }
});

test("snmp: missing or invalid SNMP_MODE fails safely into mock mode", () => {
  const prevVercel = process.env.VERCEL;
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevMode = process.env.SNMP_MODE;

  try {
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;

    for (const invalid of [undefined, "", "production", "invalid", "LIVE_ONLY"]) {
      if (invalid === undefined) delete process.env.SNMP_MODE;
      else process.env.SNMP_MODE = invalid;
      assert.equal(getSnmpMode(), "mock");
      assert.throws(() => assertLiveSnmpAllowed(), /SNMP_MODE is not set to live/);
    }
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercelEnv;
    if (prevMode === undefined) delete process.env.SNMP_MODE;
    else process.env.SNMP_MODE = prevMode;
  }
});

test("snmp: pollPduOutlets preserves simulated outlet ON/OFF states across polls", async () => {
  const prevMode = process.env.SNMP_MODE;
  process.env.SNMP_MODE = "mock";

  try {
    const existing = [
      { outletNumber: 1, status: "OFF" }, // toggled OFF by user
      { outletNumber: 3, status: "ON" }, // toggled ON by user (default would be OFF)
      { outletNumber: 6, status: "UNKNOWN" }, // unknown falls back to deterministic default
    ];

    const poll = await snmpService.pollPduOutlets(MOCK_PDU, MOCK_CRED, existing);
    assert.equal(poll.mode, "mock");
    assert.equal(poll.outlets.find((o) => o.outletNumber === 1)?.status, "OFF");
    assert.equal(poll.outlets.find((o) => o.outletNumber === 3)?.status, "ON");
    assert.equal(poll.outlets.find((o) => o.outletNumber === 6)?.status, "OFF");
  } finally {
    if (prevMode === undefined) delete process.env.SNMP_MODE;
    else process.env.SNMP_MODE = prevMode;
  }
});

test("snmp: sanitizeSnmpText strips control characters and clamps length", () => {
  assert.equal(sanitizeSnmpText("  AP7900B\x00\r\n\tUnit  ", 120), "AP7900B Unit");
  assert.equal(sanitizeSnmpText("A".repeat(200), 50)?.length, 50);
  assert.equal(sanitizeSnmpText("\x00\x01  ", 120), null);
});

test("csv: sanitizeCsvCell and toCsv neutralize formula injection and control chars", () => {
  assert.equal(sanitizeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(sanitizeCsvCell("  +cmd|' /C calc'!A0"), "'  +cmd|' /C calc'!A0");
  assert.equal(sanitizeCsvCell("\t-1+1"), "'\t-1+1");
  assert.equal(sanitizeCsvCell(" @HYPERLINK(\"http://x\")"), "\"' @HYPERLINK(\"\"http://x\"\")\"");
  assert.equal(sanitizeCsvCell("ok\0val"), "okval");

  const csv = toCsv(["name", "note"], [
    { name: "PDU-1", note: "=1+1" },
    { name: "PDU-2", note: "line1\nline2" },
  ]);
  assert.equal(csv, 'name,note\r\nPDU-1,\'=1+1\r\nPDU-2,"line1\nline2"');
});

test("security: parseIntQueryParam and parseDateQueryParam reject invalid inputs with 400", () => {
  assert.equal(parseIntQueryParam(null, 25, 10, 100, "pageSize"), 25);
  assert.equal(parseIntQueryParam("50", 25, 10, 100, "pageSize"), 50);

  assert.throws(
    () => parseIntQueryParam("abc", 1, 1, 100, "page"),
    (err: unknown) => err instanceof AuthzError && err.status === 400
  );
  assert.throws(
    () => parseIntQueryParam("999", 25, 10, 100, "pageSize"),
    (err: unknown) => err instanceof AuthzError && err.status === 400
  );
  assert.throws(
    () => parseDateQueryParam("not-a-date", "from"),
    (err: unknown) => err instanceof AuthzError && err.status === 400
  );

  const endOfDay = parseDateQueryParam("2026-12-24", "to", true);
  assert.equal(endOfDay?.toISOString(), "2026-12-24T23:59:59.999Z");
});

test("validation: strict hostname validation and case-insensitive tag normalization", () => {
  const deduped = tagsSchema.parse(["  Test ", "test", "Prod   Rack", "prod rack"]);
  assert.deepEqual(deduped, ["Test", "Prod Rack"]);

  const badHost = createPduSchema.safeParse({
    name: "Bad PDU",
    fqdn: "invalid host with spaces!",
    macAddress: "11-22-33-44-55-66",
    model: "AP7900B",
    snmp: { snmpVersion: "v2c", community: "public" },
  });
  assert.equal(badHost.success, false);

  const goodUpdate = updatePduSchema.safeParse({
    fqdn: "pdu-core-01.corp.local",
  });
  assert.equal(goodUpdate.success, true);
});

test("authz: mixed-permission role ranking enforces outlet_power threshold", () => {
  const roles: AccessRole[] = ["viewer", "outlet_power", "pdu_power"];
  assert.equal(ROLE_RANK[roles[0]] >= ROLE_RANK.outlet_power, false);
  assert.equal(ROLE_RANK[roles[1]] >= ROLE_RANK.outlet_power, true);
  assert.equal(ROLE_RANK[roles[2]] >= ROLE_RANK.outlet_power, true);
});

test("bulk-power: redacts unauthorized metadata and enforces mixed/partial-PDU permissions", () => {
  const pduA = "00000000-0000-4000-8000-0000000000a1";
  const pduB = "00000000-0000-4000-8000-0000000000b1";
  const out1 = "00000000-0000-4000-8000-000000000001";
  const out2 = "00000000-0000-4000-8000-000000000002";
  const out3 = "00000000-0000-4000-8000-000000000003";

  // 1. User with no grants
  const noGrants = {
    isAdmin: false,
    pduWideRoleMap: new Map<string, AccessRole>(),
    outletRoleMap: new Map<string, AccessRole>(),
  };
  const deniedNoGrant = evaluateOutletBulkAccess(noGrants, pduA, out1);
  assert.deepEqual(deniedNoGrant, { allowed: false, canView: false });

  const redacted = buildBulkDeniedResult(
    out1,
    deniedNoGrant.canView,
    { outletNumber: 4, label: "Secret Core Router" },
    "Secret-PDU-A"
  );
  assert.equal(redacted.ok, false);
  assert.equal(redacted.outletNumber, 0);
  assert.equal(redacted.label, "Restricted Outlet");
  assert.equal(redacted.pduName, undefined);

  // 2. Partial-PDU user: outlet_power on out1, viewer on pduB, no access on out2
  const partialScope = {
    isAdmin: false,
    pduWideRoleMap: new Map<string, AccessRole>([[pduB, "viewer"]]),
    outletRoleMap: new Map<string, AccessRole>([[out1, "outlet_power"]]),
  };
  assert.deepEqual(evaluateOutletBulkAccess(partialScope, pduA, out1), {
    allowed: true,
    canView: true,
  });
  assert.deepEqual(evaluateOutletBulkAccess(partialScope, pduA, out2), {
    allowed: false,
    canView: false,
  });
  const viewerOnly = evaluateOutletBulkAccess(partialScope, pduB, out3);
  assert.deepEqual(viewerOnly, { allowed: false, canView: true });
  const viewerDenied = buildBulkDeniedResult(
    out3,
    viewerOnly.canView,
    { outletNumber: 3, label: "Viewer Outlet" },
    "PDU-B"
  );
  assert.equal(viewerDenied.outletNumber, 3);
  assert.equal(viewerDenied.pduName, "PDU-B");

  // 3. Summary counts never double-count warnings
  const summary = summarizeBulkResults([
    { outletId: out1, outletNumber: 1, label: "O1", ok: true, status: "ON" },
    {
      outletId: out2,
      outletNumber: 2,
      label: "O2",
      ok: true,
      status: "ON",
      warning: "High latency",
    },
    redacted,
  ]);
  assert.deepEqual(summary, {
    succeededCount: 2,
    cleanSuccessCount: 1,
    warningCount: 1,
    failedCount: 1,
  });
  assert.equal(
    summary.cleanSuccessCount + summary.warningCount + summary.failedCount,
    3
  );
});

test("snmp: ordinary mock PDUs preserve configured model and outletCount across vendor profiles", async () => {
  const prevMode = process.env.SNMP_MODE;
  process.env.SNMP_MODE = "mock";

  try {
    const cases: Array<{ profile: string; model: string; count: number }> = [
      { profile: "apc", model: "AP8932", count: 24 },
      { profile: "eaton", model: "PDUMH15NET2LX", count: 16 },
      { profile: "raritan", model: "PX3-5190", count: 24 },
    ];

    for (const c of cases) {
      const unit: Pdu = {
        ...MOCK_PDU,
        name: `Ord-${c.model}`,
        vendorOidProfile: c.profile,
        model: c.model,
        outletCount: c.count,
        tags: ["prod"],
      };
      const poll = await snmpService.pollPduOutlets(unit, MOCK_CRED, [
        { outletNumber: 2, status: "OFF" },
      ]);
      assert.equal(poll.mode, "mock");
      assert.equal(poll.probe.model, c.model);
      assert.equal(poll.probe.outletCount, c.count);
      assert.equal(poll.probe.vendorOidProfile, c.profile);
      assert.equal(poll.outlets.length, c.count);
      assert.equal(poll.outlets.find((o) => o.outletNumber === 2)?.status, "OFF");
    }
  } finally {
    if (prevMode === undefined) delete process.env.SNMP_MODE;
    else process.env.SNMP_MODE = prevMode;
  }
});

test("security: parseJsonBody rejects oversized streamed bodies without Content-Length", async () => {
  const chunk = new TextEncoder().encode("x".repeat(2048));
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(chunk);
      controller.enqueue(chunk);
      controller.close();
    },
  });

  const req = new Request("https://example.com/api/test", {
    method: "POST",
    body: stream,
    duplex: "half",
  } as RequestInit);

  await assert.rejects(
    () => parseJsonBody(req, 1024),
    (err: unknown) => err instanceof AuthzError && err.status === 413
  );
});

test("bulk-power: syncBulkSelectionMap updates status and metadata while preserving cross-page entries", () => {
  const page1Id = "00000000-0000-4000-8000-000000000101";
  const page2Id = "00000000-0000-4000-8000-000000000202";

  const initial = new Map([
    [
      page1Id,
      {
        id: page1Id,
        pduId: "pdu-1",
        pduName: "PDU-1",
        outletNumber: 1,
        label: "Old Label",
        connectedDeviceName: "Old Device",
        status: "ON",
      },
    ],
    [
      page2Id,
      {
        id: page2Id,
        pduId: "pdu-2",
        pduName: "PDU-2",
        outletNumber: 5,
        label: "Off-Page Outlet",
        connectedDeviceName: "Off-Page Device",
        status: "OFF",
      },
    ],
  ]);

  const synced = syncBulkSelectionMap(initial, [
    {
      id: page1Id,
      label: "Updated Label",
      connectedDeviceName: "Updated Device",
      status: "OFF",
    },
  ]);

  assert.equal(synced.get(page1Id)?.status, "OFF");
  assert.equal(synced.get(page1Id)?.label, "Updated Label");
  assert.equal(synced.get(page1Id)?.connectedDeviceName, "Updated Device");
  // Cross-page selection stays intact
  assert.deepEqual(synced.get(page2Id), initial.get(page2Id));
  // Calling again with identical rows returns the exact same Map reference
  assert.equal(
    syncBulkSelectionMap(synced, [
      {
        id: page1Id,
        label: "Updated Label",
        connectedDeviceName: "Updated Device",
        status: "OFF",
      },
    ]),
    synced
  );
});

test("bulk-power: off-page power and metadata updates sync without touching unrelated selections", () => {
  const offPageId = "00000000-0000-4000-8000-000000000301";
  const otherId = "00000000-0000-4000-8000-000000000302";

  const initial = new Map([
    [
      offPageId,
      {
        id: offPageId,
        pduId: "pdu-1",
        pduName: "PDU-1",
        outletNumber: 1,
        label: "Edge-1-01",
        connectedDeviceName: "Switch-A",
        status: "ON",
      },
    ],
    [
      otherId,
      {
        id: otherId,
        pduId: "pdu-2",
        pduName: "PDU-2",
        outletNumber: 2,
        label: "Edge-2-02",
        connectedDeviceName: "Server-B",
        status: "ON",
      },
    ],
  ]);

  // 1. Off-page outlet powered OFF individually while viewing page 2
  const afterPowerOff = syncBulkSelectionMap(initial, [
    { id: offPageId, status: "OFF" },
  ]);
  assert.equal(afterPowerOff.get(offPageId)?.status, "OFF");
  assert.equal(afterPowerOff.get(offPageId)?.label, "Edge-1-01");
  assert.equal(afterPowerOff.get(offPageId)?.connectedDeviceName, "Switch-A");
  assert.deepEqual(afterPowerOff.get(otherId), initial.get(otherId));

  // 2. Off-page outlet metadata edited while viewing page 2
  const afterMetadata = syncBulkSelectionMap(afterPowerOff, [
    {
      id: offPageId,
      label: "Core-Uplink-01",
      connectedDeviceName: "Core-Switch-01",
    },
  ]);
  assert.equal(afterMetadata.get(offPageId)?.status, "OFF");
  assert.equal(afterMetadata.get(offPageId)?.label, "Core-Uplink-01");
  assert.equal(afterMetadata.get(offPageId)?.connectedDeviceName, "Core-Switch-01");
  assert.deepEqual(afterMetadata.get(otherId), initial.get(otherId));

  // 3. Failed operation (no sync call / empty patch) preserves previous state
  assert.equal(syncBulkSelectionMap(afterMetadata, []), afterMetadata);
});

test("inspector: applyOutletUpdateIfSelected ignores stale async response after selection changes", () => {
  const outletA = { id: "outlet-a", status: "ON", label: "A" };
  const outletB = { id: "outlet-b", status: "ON", label: "B" };

  // Async response for Outlet A arrives after user switched to Outlet B
  const afterRace = applyOutletUpdateIfSelected(outletB, "outlet-a", {
    status: "OFF",
  });
  assert.equal(afterRace, outletB);
  assert.equal(afterRace?.status, "ON");

  // Async response for Outlet A arrives after inspector was closed
  assert.equal(
    applyOutletUpdateIfSelected<{ id: string; status: string; label: string }>(
      null,
      "outlet-a",
      { status: "OFF" }
    ),
    null
  );

  // Async response applies cleanly when Outlet A is still selected
  const validUpdate = applyOutletUpdateIfSelected(outletA, "outlet-a", {
    status: "OFF",
  });
  assert.deepEqual(validUpdate, { id: "outlet-a", status: "OFF", label: "A" });
});

test("ui-helpers: computeOutletDistribution handles zero-count, rounding, and mixed states without exceeding 100%", () => {
  // 1. Zero total outlets must not report 100% UNKNOWN
  const empty = computeOutletDistribution({
    totalOutlets: 0,
    onCount: 0,
    offCount: 0,
    unknownCount: 0,
  });
  assert.equal(empty.isEmpty, true);
  assert.equal(empty.onPct, 0);
  assert.equal(empty.offPct, 0);
  assert.equal(empty.unknownPct, 0);

  // 2. 101 ON + 99 OFF out of 200 -> 51% + 49% + 0% = 100% (never 51% + 50% = 101%)
  const twoHundred = computeOutletDistribution({
    totalOutlets: 200,
    onCount: 101,
    offCount: 99,
    unknownCount: 0,
  });
  assert.equal(twoHundred.isEmpty, false);
  assert.equal(twoHundred.onPct + twoHundred.offPct + twoHundred.unknownPct, 100);
  assert.equal(twoHundred.onPct, 51);
  assert.equal(twoHundred.offPct, 49);
  assert.equal(twoHundred.unknownPct, 0);
  assert.equal(twoHundred.onWidthPct, 50.5);
  assert.equal(twoHundred.offWidthPct, 49.5);

  // 3. Mixed 3-way tie sums cleanly to 100%
  const mixed = computeOutletDistribution({
    totalOutlets: 3,
    onCount: 1,
    offCount: 1,
    unknownCount: 1,
  });
  assert.equal(mixed.onPct + mixed.offPct + mixed.unknownPct, 100);
});

test("ui-helpers: findOutletPageIndex maps rack map selection to table page or null when filtered", () => {
  const outlets = Array.from({ length: 32 }, (_, idx) => ({
    id: `outlet-${idx + 1}`,
  }));
  assert.equal(findOutletPageIndex(outlets, "outlet-32", 25), 2);
  assert.equal(findOutletPageIndex(outlets, "outlet-1", 25), 1);
  assert.equal(findOutletPageIndex(outlets.slice(0, 10), "outlet-32", 25), null);
});

test("ui-helpers: isNestedInteractiveEvent distinguishes nested controls from row surface", () => {
  const rowEl = {
    closest: () => rowEl,
  } as unknown as Element;
  const checkboxEl = {
    closest: () => checkboxEl,
  } as unknown as Element;
  const cellEl = {
    closest: () => null,
  } as unknown as Element;

  assert.equal(isNestedInteractiveEvent(checkboxEl, rowEl), true);
  assert.equal(isNestedInteractiveEvent(rowEl, rowEl), false);
  assert.equal(isNestedInteractiveEvent(cellEl, rowEl), false);
});

test("ui-helpers: semantic status and audit presentation helpers", () => {
  assert.equal(getOutletStatusMeta("ON").variant, "emerald");
  assert.equal(getOutletStatusMeta("OFF").variant, "neutral");
  assert.equal(getOutletStatusMeta("UNKNOWN").variant, "amber");
  assert.equal(getPduOnlineMeta(true).variant, "emerald");
  assert.equal(getPduOnlineMeta(false).variant, "rose");

  assert.equal(getAuditOutcomeMeta(false, null).variant, "rose");
  assert.equal(getAuditOutcomeMeta(true, { warning: "Slow" }).variant, "amber");
  assert.equal(getAuditOutcomeMeta(true, null).variant, "emerald");
  assert.equal(formatAuditActionLabel("OUTLET_OFF"), "Outlet Power Off");
  assert.equal(formatAuditActionLabel("ADMIN_CSV_EXPORT"), "CSV Export Downloaded");
});

test("audit: sanitizeAuditDetails and sanitizeAuditErrorMessage strip secrets and connection strings", () => {
  const sanitized = sanitizeAuditDetails({
    mode: "mock",
    outletNumber: 7,
    warning: "Slow response",
    authPassword: "super-secret-password",
    privPassword: "priv-secret-password",
    community: "private-community",
    nested: {
      authCiphertext: "nonce:tag:cipher",
      token: "Bearer abc.def.ghi",
      safeField: "keep-me",
    },
    inlineConn: "Failed connecting to postgresql://admin:pw@db.example.com:5432/azula",
  });

  assert.ok(sanitized);
  assert.equal(sanitized.mode, "mock");
  assert.equal(sanitized.outletNumber, 7);
  assert.equal(sanitized.warning, "Slow response");
  assert.equal("authPassword" in sanitized, false);
  assert.equal("privPassword" in sanitized, false);
  assert.equal("community" in sanitized, false);
  assert.deepEqual(sanitized.nested, { safeField: "keep-me" });
  assert.equal(sanitized.inlineConn, "Failed connecting to [REDACTED]");

  const scrubbedErr = sanitizeAuditErrorMessage(
    "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig failed for postgresql://u:p@host/db"
  );
  assert.equal(scrubbedErr, "Authorization: Bearer [REDACTED] failed for [REDACTED]");
});

test("audit: isSystemAuditAction validates only canonical system actions", () => {
  assert.ok(SYSTEM_AUDIT_ACTIONS.length >= 15);
  for (const act of SYSTEM_AUDIT_ACTIONS) {
    assert.equal(isSystemAuditAction(act), true);
  }
  assert.equal(isSystemAuditAction("ARBITRARY_ACTION"), false);
  assert.equal(isSystemAuditAction("OUTLET_"), false);
  assert.equal(isSystemAuditAction(""), false);
});
