import assert from "node:assert/strict";
import test from "node:test";
import {
  AuthzError,
  handleApiError,
  requireAdmin,
  requireSession,
  ROLE_RANK,
} from "../lib/authz";
import { sanitizeCallbackUrl } from "../lib/pocket-id";
import type { SessionUser } from "../lib/session";

const ADMIN_USER: SessionUser = {
  userId: "mock-sub-admin",
  email: "admin@azula.local",
  name: "Admin",
  isAdmin: true,
  teamIds: [],
};

const REGULAR_USER: SessionUser = {
  userId: "mock-sub-dev",
  email: "dev@azula.local",
  name: "Dev",
  isAdmin: false,
  teamIds: ["team-1"],
};

test("authz: ROLE_RANK maintains strict pdu_power > outlet_power > viewer hierarchy", () => {
  assert.ok(ROLE_RANK.pdu_power > ROLE_RANK.outlet_power);
  assert.ok(ROLE_RANK.outlet_power > ROLE_RANK.viewer);
});

test("authz: requireSession and requireAdmin enforce 401 and 403", () => {
  assert.throws(
    () => requireSession(null),
    (err: unknown) => err instanceof AuthzError && err.status === 401
  );
  assert.deepEqual(requireSession(REGULAR_USER), REGULAR_USER);

  assert.throws(
    () => requireAdmin(null),
    (err: unknown) => err instanceof AuthzError && err.status === 401
  );
  assert.throws(
    () => requireAdmin(REGULAR_USER),
    (err: unknown) => err instanceof AuthzError && err.status === 403
  );
  assert.deepEqual(requireAdmin(ADMIN_USER), ADMIN_USER);
});

test("authz: handleApiError maps AuthzError statuses and redacts unexpected errors", async () => {
  const conflictRes = handleApiError(new AuthzError("Duplicate MAC", 409));
  assert.equal(conflictRes.status, 409);
  assert.deepEqual(await conflictRes.json(), { error: "Duplicate MAC" });

  const notFoundRes = handleApiError(new AuthzError("PDU not found", 404));
  assert.equal(notFoundRes.status, 404);

  const origErr = console.error;
  console.error = () => {};
  try {
    const unknownRes = handleApiError(new Error("secret database connection string"));
    assert.equal(unknownRes.status, 500);
    const body = await unknownRes.json();
    assert.equal(body.error, "Internal server error");
  } finally {
    console.error = origErr;
  }
});

test("pocket-id: sanitizeCallbackUrl prevents open redirects", () => {
  assert.equal(sanitizeCallbackUrl(undefined), "/");
  assert.equal(sanitizeCallbackUrl(""), "/");
  assert.equal(sanitizeCallbackUrl("https://evil.example/phish"), "/");
  assert.equal(sanitizeCallbackUrl("//evil.example/phish"), "/");
  assert.equal(sanitizeCallbackUrl("/\\evil.example"), "/");
  assert.equal(sanitizeCallbackUrl("/admin"), "/admin");
  assert.equal(sanitizeCallbackUrl("/pdu/123?tab=outlets"), "/pdu/123?tab=outlets");
  assert.equal(sanitizeCallbackUrl(["/admin/audit", "/ignored"]), "/admin/audit");
});
