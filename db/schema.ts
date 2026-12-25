import { sql } from "drizzle-orm";
import { VENDOR_PROFILE_IDS } from "../lib/snmp-profiles";
import {
  bigserial,
  boolean,
  check,
  index,
  inet,
  integer,
  jsonb,
  macaddr,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const pduMgmt = pgSchema("pdu_mgmt");

export const teams = pduMgmt.table("teams", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  externalGroupId: text("external_group_id").unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const snmpCredentials = pduMgmt.table(
  "snmp_credentials",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    profileName: text("profile_name").notNull().unique(),
    snmpVersion: text("snmp_version").default("v3").notNull(),
    communityCiphertext: text("community_ciphertext"),
    username: text("username").default("").notNull(),
    securityLevel: text("security_level").default("authPriv").notNull(),
    authProtocol: text("auth_protocol"),
    authCiphertext: text("auth_ciphertext"),
    privProtocol: text("priv_protocol"),
    privCiphertext: text("priv_ciphertext"),
    keyVersion: integer("key_version").default(1).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    check(
      "snmp_credentials_snmp_version_check",
      sql`${t.snmpVersion} IN ('v2c', 'v3')`
    ),
    check(
      "snmp_credentials_security_level_check",
      sql`${t.securityLevel} IN ('noAuthNoPriv', 'authNoPriv', 'authPriv')`
    ),
  ]
);

export const pdus = pduMgmt.table(
  "pdus",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    fqdn: text("fqdn").unique(),
    ip: inet("ip"),
    macAddress: macaddr("mac_address"),
    location: text("location").default("").notNull(),
    outletCount: integer("outlet_count").notNull(),
    vendorOidProfile: text("vendor_oid_profile").notNull(),
    model: text("model"),
    tags: text("tags").array().default(sql`'{}'::text[]`).notNull(),
    credentialId: uuid("credential_id")
      .notNull()
      .references(() => snmpCredentials.id, { onDelete: "restrict" }),
    isOnline: boolean("is_online").default(true).notNull(),
    lastPolledAt: timestamp("last_polled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    check("pdus_outlet_count_check", sql`${t.outletCount} BETWEEN 1 AND 128`),
    check(
      "pdus_vendor_oid_profile_check",
      sql.raw(
        `vendor_oid_profile IN (${VENDOR_PROFILE_IDS.map((id) => `'${id}'`).join(", ")})`
      )
    ),
    check("pdus_fqdn_or_ip_check", sql`${t.fqdn} IS NOT NULL OR ${t.ip} IS NOT NULL`),
    uniqueIndex("pdus_fqdn_lower_uidx")
      .on(sql`lower(${t.fqdn})`)
      .where(sql`${t.fqdn} IS NOT NULL`),
    uniqueIndex("pdus_mac_address_unique_idx")
      .on(t.macAddress)
      .where(
        sql`${t.macAddress} IS NOT NULL AND ${t.macAddress} <> '11:22:33:44:55:66'::macaddr`
      ),
  ]
);

export const outlets = pduMgmt.table(
  "outlets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    pduId: uuid("pdu_id")
      .notNull()
      .references(() => pdus.id, { onDelete: "cascade" }),
    outletNumber: integer("outlet_number").notNull(),
    label: text("label").default("").notNull(),
    connectedMac: macaddr("connected_mac"),
    connectedDeviceName: text("connected_device_name").default("").notNull(),
    status: text("status").default("UNKNOWN").notNull(),
    statusUpdatedAt: timestamp("status_updated_at", { withTimezone: true }),
  },
  (t) => [
    check("outlets_outlet_number_check", sql`${t.outletNumber} > 0`),
    check("outlets_status_check", sql`${t.status} IN ('ON', 'OFF', 'UNKNOWN')`),
    uniqueIndex("outlets_pdu_id_outlet_number_uidx").on(t.pduId, t.outletNumber),
    index("outlets_pdu_id_idx").on(t.pduId),
    index("outlets_connected_mac_idx")
      .on(t.connectedMac)
      .where(sql`${t.connectedMac} IS NOT NULL`),
    uniqueIndex("outlets_connected_mac_unique_idx")
      .on(t.connectedMac)
      .where(
        sql`${t.connectedMac} IS NOT NULL AND ${t.connectedMac} <> '11:22:33:44:55:66'::macaddr`
      ),
  ]
);

export const accessGrants = pduMgmt.table(
  "access_grants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    principalType: text("principal_type").notNull(),
    userSub: text("user_sub"),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
    pduId: uuid("pdu_id")
      .notNull()
      .references(() => pdus.id, { onDelete: "cascade" }),
    outletId: uuid("outlet_id").references(() => outlets.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    check("access_grants_principal_type_check", sql`${t.principalType} IN ('user', 'team')`),
    check("access_grants_role_check", sql`${t.role} IN ('viewer', 'outlet_power', 'pdu_power')`),
    check(
      "access_grants_principal_xor_check",
      sql`((${t.principalType} = 'user' AND ${t.userSub} IS NOT NULL AND ${t.teamId} IS NULL) OR (${t.principalType} = 'team' AND ${t.teamId} IS NOT NULL AND ${t.userSub} IS NULL))`
    ),
    index("access_grants_user_sub_idx")
      .on(t.userSub)
      .where(sql`${t.principalType} = 'user'`),
    index("access_grants_team_id_idx")
      .on(t.teamId)
      .where(sql`${t.principalType} = 'team'`),
  ]
);

export const auditLogs = pduMgmt.table(
  "audit_logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    actorSub: text("actor_sub").notNull(),
    actorEmail: text("actor_email").notNull(),
    pduId: uuid("pdu_id").references(() => pdus.id, { onDelete: "set null" }),
    outletId: uuid("outlet_id").references(() => outlets.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    success: boolean("success").notNull(),
    details: jsonb("details").$type<Record<string, unknown> | null>(),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("audit_logs_created_at_idx").on(t.createdAt.desc())]
);

export type Team = typeof teams.$inferSelect;
export type SnmpCredential = typeof snmpCredentials.$inferSelect;
export type Pdu = typeof pdus.$inferSelect;
export type Outlet = typeof outlets.$inferSelect;
export type AccessGrant = typeof accessGrants.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
