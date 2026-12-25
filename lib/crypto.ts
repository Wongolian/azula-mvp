import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const NONCE_BYTES = 12;

function getMasterKey(): Buffer {
  const raw = process.env.SNMP_MASTER_KEY?.trim();
  if (!raw) {
    throw new Error("SNMP_MASTER_KEY environment variable is required");
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }

  const b64 = Buffer.from(raw, "base64");
  if (b64.length === 32) {
    return b64;
  }

  throw new Error(
    "SNMP_MASTER_KEY must be a 32-byte key encoded as 64 hex chars or 44-char base64"
  );
}

/**
 * Encrypts a plaintext SNMPv3 secret using AES-256-GCM.
 * Output format: `nonce:tag:ciphertext` (base64 segments).
 */
export function encryptSecret(plaintext: string): string {
  const key = getMasterKey();
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, nonce);

  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    nonce.toString("base64"),
    tag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

/**
 * Decrypts an AES-256-GCM payload formatted as `nonce:tag:ciphertext`.
 */
export function decryptSecret(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted secret format");
  }

  const [nonceB64, tagB64, ciphertextB64] = parts;
  const key = getMasterKey();
  const nonce = Buffer.from(nonceB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const ciphertext = Buffer.from(ciphertextB64, "base64");

  const decipher = createDecipheriv(ALGORITHM, key, nonce);
  decipher.setAuthTag(tag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}
