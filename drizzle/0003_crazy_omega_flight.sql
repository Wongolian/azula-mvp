ALTER TABLE "pdu_mgmt"."snmp_credentials" ALTER COLUMN "username" SET DEFAULT '';--> statement-breakpoint
ALTER TABLE "pdu_mgmt"."snmp_credentials" ALTER COLUMN "security_level" SET DEFAULT 'authPriv';--> statement-breakpoint
ALTER TABLE "pdu_mgmt"."snmp_credentials" ADD COLUMN "snmp_version" text DEFAULT 'v3' NOT NULL;--> statement-breakpoint
ALTER TABLE "pdu_mgmt"."snmp_credentials" ADD COLUMN "community_ciphertext" text;--> statement-breakpoint
ALTER TABLE "pdu_mgmt"."snmp_credentials" ADD CONSTRAINT "snmp_credentials_snmp_version_check" CHECK ("pdu_mgmt"."snmp_credentials"."snmp_version" IN ('v2c', 'v3'));