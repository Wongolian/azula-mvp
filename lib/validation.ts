import { isIP } from "node:net";
import { z } from "zod";
import { VENDOR_PROFILE_IDS } from "./snmp-profiles";

const MAC_REGEX = /^([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}$/;
const HOSTNAME_REGEX =
  /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;

export function isValidHostnameOrIp(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /[\s\x00-\x1F\x7F]/.test(trimmed)) return false;
  if (isIP(trimmed) !== 0) return true;
  return HOSTNAME_REGEX.test(trimmed);
}

export function normalizeTagValue(tag: string): string {
  return tag.trim().replace(/\s+/g, " ");
}

export function normalizeOptionalString(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export function normalizeMacAddress(value: string | null | undefined): string | null {
  const normalized = normalizeOptionalString(value);
  if (!normalized) return null;
  const hex = normalized.replace(/[:.\-\s]/g, "").toLowerCase();
  if (/^[0-9a-f]{12}$/.test(hex)) {
    return hex.match(/.{2}/g)!.join(":");
  }
  return normalized.replace(/-/g, ":").toLowerCase();
}

/**
 * Strips `:`, `-`, `.`, and whitespace from a search query and returns the
 * lowercase hex string if it looks like a full or partial MAC address (2-12 hex chars).
 */
export function extractMacSearchHex(query: string): string | null {
  const stripped = query.replace(/[:.\-\s]/g, "").toLowerCase();
  return /^[0-9a-f]{2,12}$/.test(stripped) ? stripped : null;
}

const optionalMacSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => normalizeMacAddress(v))
  .refine((v) => v === null || MAC_REGEX.test(v), {
    message: "Invalid MAC address format (expected aa:bb:cc:dd:ee:ff)",
  });

const optionalIpSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => normalizeOptionalString(v))
  .refine((v) => v === null || isIP(v) !== 0, {
    message: "Invalid IPv4/IPv6 address",
  });

export const securityLevelSchema = z.enum(["noAuthNoPriv", "authNoPriv", "authPriv"]);
export const vendorOidProfileSchema = z.enum(VENDOR_PROFILE_IDS);
export const accessRoleSchema = z.enum(["viewer", "outlet_power", "pdu_power"]);
export const outletPowerActionSchema = z.enum(["ON", "OFF", "REBOOT"]);

export const tagsSchema = z
  .array(
    z
      .string()
      .transform((v) => normalizeTagValue(v))
      .refine((v) => v.length >= 1 && v.length <= 60, {
        message: "Tag must be between 1 and 60 characters",
      })
  )
  .max(25)
  .transform((arr) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of arr) {
      const key = item.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }
    return out;
  });

export const inlineSnmpV2Schema = z
  .object({
    snmpVersion: z.literal("v2c"),
    community: z.string().trim().min(1, "Community name is required").max(200),
  })
  .strict();

export const inlineSnmpV3Schema = z
  .object({
    snmpVersion: z.literal("v3"),
    securityLevel: securityLevelSchema.default("authPriv"),
    username: z.string().trim().min(1, "SNMPv3 username is required").max(100),
    authProtocol: z
      .enum(["MD5", "SHA", "SHA256", "SHA512"])
      .optional()
      .nullable()
      .default("SHA"),
    authPassword: z
      .string()
      .max(200)
      .optional()
      .nullable()
      .transform((v) => normalizeOptionalString(v)),
    privProtocol: z
      .enum(["DES", "AES", "AES256B", "AES256R"])
      .optional()
      .nullable()
      .default("DES"),
    privPassword: z
      .string()
      .max(200)
      .optional()
      .nullable()
      .transform((v) => normalizeOptionalString(v)),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.securityLevel !== "noAuthNoPriv") {
      if (!data.authProtocol || !data.authPassword) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "SNMP Auth Protocol and Password are required for authNoPriv/authPriv",
          path: ["authPassword"],
        });
      }
    }
    if (data.securityLevel === "authPriv") {
      if (!data.privProtocol || !data.privPassword) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "SNMP Privacy Protocol and Privacy Password are required for authPriv",
          path: ["privPassword"],
        });
      }
    }
  });

export const inlineSnmpConfigSchema = z.union([
  inlineSnmpV2Schema,
  inlineSnmpV3Schema,
]);

export type InlineSnmpConfig = z.infer<typeof inlineSnmpConfigSchema>;

export const createPduSchema = z
  .object({
    name: z.string().trim().min(1, "PDU Name is required").max(120),
    fqdn: z
      .string()
      .trim()
      .min(1, "Hostname is required")
      .max(253)
      .refine((v) => isValidHostnameOrIp(v), {
        message: "Invalid hostname (FQDN) or IP format",
      }),
    ip: optionalIpSchema,
    macAddress: z
      .string()
      .trim()
      .min(1, "MAC address is required")
      .transform((v) => normalizeMacAddress(v))
      .refine((v): v is string => v !== null && MAC_REGEX.test(v), {
        message: "Invalid MAC address format (expected 11-22-33-44-55-66)",
      }),
    location: z.string().trim().max(200).default(""),
    outletCount: z.coerce.number().int().min(1).max(128).optional(),
    vendorOidProfile: vendorOidProfileSchema.optional(),
    model: z.string().trim().min(1, "PDU model is required").max(120),
    tags: tagsSchema.optional().default([]),
    snmp: inlineSnmpConfigSchema,
    verifySnmp: z.boolean().optional().default(true),
    isOnline: z.boolean().optional().default(true),
  });

export const updatePduSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    fqdn: z
      .string()
      .trim()
      .max(253)
      .optional()
      .nullable()
      .transform((v) => normalizeOptionalString(v))
      .refine((v) => v === null || isValidHostnameOrIp(v), {
        message: "Invalid hostname (FQDN) or IP format",
      }),
    ip: optionalIpSchema,
    macAddress: optionalMacSchema,
    location: z.string().trim().max(200).optional(),
    vendorOidProfile: vendorOidProfileSchema.optional(),
    model: z
      .string()
      .trim()
      .max(120)
      .optional()
      .nullable()
      .transform((v) => normalizeOptionalString(v)),
    tags: tagsSchema.optional(),
    snmp: inlineSnmpConfigSchema.optional(),
    isOnline: z.boolean().optional(),
  })
  .strict();

export const updateOutletMetadataSchema = z
  .object({
    label: z.string().trim().max(120).optional(),
    connectedMac: optionalMacSchema,
    connectedDeviceName: z.string().trim().max(120).optional(),
  })
  .strict();

export const outletPowerBodySchema = z
  .object({
    action: outletPowerActionSchema,
  })
  .strict();

export const createCredentialSchema = z
  .object({
    profileName: z.string().trim().min(1).max(100),
    username: z.string().trim().min(1).max(100),
    securityLevel: securityLevelSchema,
    authProtocol: z
      .enum(["MD5", "SHA", "SHA256", "SHA512"])
      .optional()
      .nullable()
      .transform((v) => v ?? null),
    authPassword: z
      .string()
      .optional()
      .nullable()
      .transform((v) => normalizeOptionalString(v)),
    privProtocol: z
      .enum(["DES", "AES", "AES256B", "AES256R"])
      .optional()
      .nullable()
      .transform((v) => v ?? null),
    privPassword: z
      .string()
      .optional()
      .nullable()
      .transform((v) => normalizeOptionalString(v)),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.securityLevel !== "noAuthNoPriv") {
      if (!data.authProtocol || !data.authPassword) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Auth protocol and password are required for authNoPriv/authPriv",
          path: ["authPassword"],
        });
      }
    }
    if (data.securityLevel === "authPriv") {
      if (!data.privProtocol || !data.privPassword) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Privacy protocol and password are required for authPriv",
          path: ["privPassword"],
        });
      }
    }
  });

export const updateCredentialSchema = z
  .object({
    profileName: z.string().trim().min(1).max(100).optional(),
    username: z.string().trim().min(1).max(100).optional(),
    securityLevel: securityLevelSchema.optional(),
    authProtocol: z
      .enum(["MD5", "SHA", "SHA256", "SHA512"])
      .optional()
      .nullable(),
    authPassword: z
      .string()
      .optional()
      .nullable()
      .transform((v) => normalizeOptionalString(v)),
    privProtocol: z
      .enum(["DES", "AES", "AES256B", "AES256R"])
      .optional()
      .nullable(),
    privPassword: z
      .string()
      .optional()
      .nullable()
      .transform((v) => normalizeOptionalString(v)),
  })
  .strict();

export const createTeamSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    externalGroupId: z
      .string()
      .trim()
      .max(200)
      .optional()
      .nullable()
      .transform((v) => normalizeOptionalString(v)),
  })
  .strict();

export const updateTeamSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    externalGroupId: z
      .string()
      .trim()
      .max(200)
      .optional()
      .nullable()
      .transform((v) => normalizeOptionalString(v)),
  })
  .strict();

export const createGrantSchema = z
  .object({
    principalType: z.enum(["user", "team"]),
    userSub: z
      .string()
      .trim()
      .max(200)
      .optional()
      .nullable()
      .transform((v) => normalizeOptionalString(v)),
    teamId: z
      .string()
      .uuid()
      .optional()
      .nullable()
      .transform((v) => v ?? null),
    pduId: z.string().uuid(),
    outletId: z
      .string()
      .uuid()
      .optional()
      .nullable()
      .transform((v) => v ?? null),
    role: accessRoleSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.principalType === "user") {
      if (!data.userSub || data.teamId !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "User grants require userSub and must not set teamId",
          path: ["userSub"],
        });
      }
    } else if (!data.teamId || data.userSub !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Team grants require teamId and must not set userSub",
        path: ["teamId"],
      });
    }
  });
