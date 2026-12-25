CREATE SCHEMA "pdu_mgmt";
--> statement-breakpoint
CREATE TABLE "pdu_mgmt"."access_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principal_type" text NOT NULL,
	"user_sub" text,
	"team_id" uuid,
	"pdu_id" uuid NOT NULL,
	"outlet_id" uuid,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_grants_principal_type_check" CHECK ("pdu_mgmt"."access_grants"."principal_type" IN ('user', 'team')),
	CONSTRAINT "access_grants_role_check" CHECK ("pdu_mgmt"."access_grants"."role" IN ('viewer', 'outlet_power', 'pdu_power')),
	CONSTRAINT "access_grants_principal_xor_check" CHECK ((("pdu_mgmt"."access_grants"."principal_type" = 'user' AND "pdu_mgmt"."access_grants"."user_sub" IS NOT NULL AND "pdu_mgmt"."access_grants"."team_id" IS NULL) OR ("pdu_mgmt"."access_grants"."principal_type" = 'team' AND "pdu_mgmt"."access_grants"."team_id" IS NOT NULL AND "pdu_mgmt"."access_grants"."user_sub" IS NULL)))
);
--> statement-breakpoint
CREATE TABLE "pdu_mgmt"."audit_logs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"actor_sub" text NOT NULL,
	"actor_email" text NOT NULL,
	"pdu_id" uuid,
	"outlet_id" uuid,
	"action" text NOT NULL,
	"success" boolean NOT NULL,
	"details" jsonb,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pdu_mgmt"."outlets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pdu_id" uuid NOT NULL,
	"outlet_number" integer NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"connected_mac" "macaddr",
	"connected_device_name" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'UNKNOWN' NOT NULL,
	"status_updated_at" timestamp with time zone,
	CONSTRAINT "outlets_outlet_number_check" CHECK ("pdu_mgmt"."outlets"."outlet_number" > 0),
	CONSTRAINT "outlets_status_check" CHECK ("pdu_mgmt"."outlets"."status" IN ('ON', 'OFF', 'UNKNOWN'))
);
--> statement-breakpoint
CREATE TABLE "pdu_mgmt"."pdus" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"fqdn" text,
	"ip" "inet",
	"mac_address" "macaddr",
	"location" text DEFAULT '' NOT NULL,
	"outlet_count" integer NOT NULL,
	"vendor_oid_profile" text NOT NULL,
	"credential_id" uuid NOT NULL,
	"is_online" boolean DEFAULT true NOT NULL,
	"last_polled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pdus_fqdn_unique" UNIQUE("fqdn"),
	CONSTRAINT "pdus_outlet_count_check" CHECK ("pdu_mgmt"."pdus"."outlet_count" BETWEEN 1 AND 128),
	CONSTRAINT "pdus_vendor_oid_profile_check" CHECK ("pdu_mgmt"."pdus"."vendor_oid_profile" IN ('apc', 'raritan', 'eaton', 'cyberpower')),
	CONSTRAINT "pdus_fqdn_or_ip_check" CHECK ("pdu_mgmt"."pdus"."fqdn" IS NOT NULL OR "pdu_mgmt"."pdus"."ip" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "pdu_mgmt"."snmp_credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_name" text NOT NULL,
	"username" text NOT NULL,
	"security_level" text NOT NULL,
	"auth_protocol" text,
	"auth_ciphertext" text,
	"priv_protocol" text,
	"priv_ciphertext" text,
	"key_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "snmp_credentials_profile_name_unique" UNIQUE("profile_name"),
	CONSTRAINT "snmp_credentials_security_level_check" CHECK ("pdu_mgmt"."snmp_credentials"."security_level" IN ('noAuthNoPriv', 'authNoPriv', 'authPriv'))
);
--> statement-breakpoint
CREATE TABLE "pdu_mgmt"."teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"external_group_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "teams_external_group_id_unique" UNIQUE("external_group_id")
);
--> statement-breakpoint
ALTER TABLE "pdu_mgmt"."access_grants" ADD CONSTRAINT "access_grants_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "pdu_mgmt"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdu_mgmt"."access_grants" ADD CONSTRAINT "access_grants_pdu_id_pdus_id_fk" FOREIGN KEY ("pdu_id") REFERENCES "pdu_mgmt"."pdus"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdu_mgmt"."access_grants" ADD CONSTRAINT "access_grants_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "pdu_mgmt"."outlets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdu_mgmt"."audit_logs" ADD CONSTRAINT "audit_logs_pdu_id_pdus_id_fk" FOREIGN KEY ("pdu_id") REFERENCES "pdu_mgmt"."pdus"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdu_mgmt"."audit_logs" ADD CONSTRAINT "audit_logs_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "pdu_mgmt"."outlets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdu_mgmt"."outlets" ADD CONSTRAINT "outlets_pdu_id_pdus_id_fk" FOREIGN KEY ("pdu_id") REFERENCES "pdu_mgmt"."pdus"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdu_mgmt"."pdus" ADD CONSTRAINT "pdus_credential_id_snmp_credentials_id_fk" FOREIGN KEY ("credential_id") REFERENCES "pdu_mgmt"."snmp_credentials"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "access_grants_user_sub_idx" ON "pdu_mgmt"."access_grants" USING btree ("user_sub") WHERE "pdu_mgmt"."access_grants"."principal_type" = 'user';--> statement-breakpoint
CREATE INDEX "access_grants_team_id_idx" ON "pdu_mgmt"."access_grants" USING btree ("team_id") WHERE "pdu_mgmt"."access_grants"."principal_type" = 'team';--> statement-breakpoint
CREATE INDEX "audit_logs_created_at_idx" ON "pdu_mgmt"."audit_logs" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "outlets_pdu_id_outlet_number_uidx" ON "pdu_mgmt"."outlets" USING btree ("pdu_id","outlet_number");--> statement-breakpoint
CREATE INDEX "outlets_pdu_id_idx" ON "pdu_mgmt"."outlets" USING btree ("pdu_id");--> statement-breakpoint
CREATE INDEX "outlets_connected_mac_idx" ON "pdu_mgmt"."outlets" USING btree ("connected_mac") WHERE "pdu_mgmt"."outlets"."connected_mac" IS NOT NULL;