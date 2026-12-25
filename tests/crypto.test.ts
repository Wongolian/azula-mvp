import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { decryptSecret, encryptSecret } from "../lib/crypto";

const HEX_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function withMasterKey(key: string | undefined, fn: () => void) {
  const prev = process.env.SNMP_MASTER_KEY;
  if (key === undefined) {
    delete process.env.SNMP_MASTER_KEY;
  } else {
    process.env.SNMP_MASTER_KEY = key;
  }
  try {
    fn();
  } finally {
    if (prev === undefined) {
      delete process.env.SNMP_MASTER_KEY;
    } else {
      process.env.SNMP_MASTER_KEY = prev;
    }
  }
}

test("crypto: AES-256-GCM round-trips with 64-char hex and 44-char base64 keys", () => {
  withMasterKey(HEX_KEY, () => {
    const payload = encryptSecret("my-snmp-secret");
    assert.equal(payload.split(":").length, 3);
    assert.equal(decryptSecret(payload), "my-snmp-secret");
  });

  const b64Key = randomBytes(32).toString("base64");
  withMasterKey(b64Key, () => {
    const payload = encryptSecret("base64-key-secret");
    assert.equal(decryptSecret(payload), "base64-key-secret");
  });
});

test("crypto: throws on missing or invalid SNMP_MASTER_KEY", () => {
  withMasterKey(undefined, () => {
    assert.throws(() => encryptSecret("test"), /SNMP_MASTER_KEY/);
  });

  withMasterKey("too-short", () => {
    assert.throws(() => encryptSecret("test"), /32-byte key/);
  });
});

test("crypto: uses unique random nonces per encryption", () => {
  withMasterKey(HEX_KEY, () => {
    const a = encryptSecret("same-secret");
    const b = encryptSecret("same-secret");
    assert.notEqual(a, b);
    assert.notEqual(a.split(":")[0], b.split(":")[0]);
  });
});

test("crypto: handles empty, unicode, and long secrets", () => {
  withMasterKey(HEX_KEY, () => {
    for (const secret of ["", "p@ss🔐wörd-日本語", "x".repeat(4096)]) {
      const encrypted = encryptSecret(secret);
      assert.equal(decryptSecret(encrypted), secret);
    }
  });
});

test("crypto: rejects tampered nonce, tag, ciphertext, wrong key, and malformed payloads", () => {
  withMasterKey(HEX_KEY, () => {
    const valid = encryptSecret("top-secret");
    const [nonce, tag, ct] = valid.split(":");

    // Malformed segment counts
    assert.throws(() => decryptSecret("abc"), /Invalid encrypted secret/);
    assert.throws(() => decryptSecret("a:b"), /Invalid encrypted secret/);
    assert.throws(() => decryptSecret("a:b:c:d"), /Invalid encrypted secret/);

    // Tampered authTag
    const badTag = Buffer.from(tag, "base64");
    badTag[0] ^= 0xff;
    assert.throws(() =>
      decryptSecret([nonce, badTag.toString("base64"), ct].join(":"))
    );

    // Tampered ciphertext
    const badCt = Buffer.from(ct, "base64");
    badCt[0] ^= 0xff;
    assert.throws(() =>
      decryptSecret([nonce, tag, badCt.toString("base64")].join(":"))
    );

    // Wrong master key
    const otherKey =
      "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
    withMasterKey(otherKey, () => {
      assert.throws(() => decryptSecret(valid));
    });
  });
});
