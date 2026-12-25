# Azula PDU Control (MVP)

A Next.js (App Router, TypeScript, Tailwind CSS) web application for managing rack PDUs and controlling individual outlets over **SNMPv3**, backed by **Neon PostgreSQL** (`pdu_mgmt` schema) and **Drizzle ORM**.

## Features
- **Scoped PostgreSQL Schema (`pdu_mgmt`)**: 6 tables (`teams`, `snmp_credentials`, `pdus`, `outlets`, `access_grants`, `audit_logs`) with constraints and partial indexes.
- **AES-256-GCM Credential Encryption**: SNMPv3 auth/priv passphrases are encrypted at rest (`nonce:tag:ciphertext` format) using `SNMP_MASTER_KEY` and never returned in API responses.
- **SNMPv3 Service (`lib/snmp.ts`)**: Supports `SNMP_MODE=mock` (default for Vercel/dev) and `SNMP_MODE=live` (via `net-snmp` over UDP/161) with vendor OID profiles (`apc`, `raritan`, `eaton`, `cyberpower`).
- **Central RBAC (`lib/authz.ts`)**: Role hierarchy (`pdu_power > outlet_power > viewer`) across user (`user_sub`) and team (`team_id`) grants, plus `isAdmin`.
- **Full Audit Trail**: Logs all power actions (`OUTLET_ON`, `OUTLET_OFF`, `OUTLET_REBOOT`, `PDU_REBOOT`) and admin CRUD mutations.

---

## 1. Environment Setup & Connecting Neon DB in Vercel

Copy `.env.example` to `.env.local` for local development, and configure the same variables in your **Vercel Project Settings -> Environment Variables**:

```bash
DATABASE_URL="postgresql://user:password@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require"
SNMP_MASTER_KEY="<64-hex-char key from: openssl rand -hex 32>"
SNMP_MODE="mock"
ENABLE_MOCK_AUTH="true"
```

> **Note:** On Vercel, keep `SNMP_MODE="mock"` unless your Vercel deployment has private network reachability (e.g. VPN/Secure Compute) to your PDUs on UDP/161.

---

## 2. Running Migrations & Seeding

Generate/apply the `pdu_mgmt` schema migration to your Neon database:

```bash
npm install
npm run db:migrate
npm run db:seed
```

The idempotent seed script (`db/seed.ts`) creates:
- **2 teams**: `NetOps Team` (`group-netops`), `Lab Engineering` (`group-lab`)
- **2 encrypted SNMPv3 profiles**: `apc-lab-authpriv`, `raritan-core-authpriv`
- **2 sample PDUs**: `Edge Rack A1 PDU` (8 outlets) and `Core Lab B2 PDU` (24 outlets) with sample `connected_mac` and `connected_device_name` entries
- **Sample RBAC grants** for testing `admin`, `ops`, and `dev` personas

---

## 3. Testing RBAC with Mock Auth

When `ENABLE_MOCK_AUTH=true`, the login gate and navbar switcher let you impersonate 3 personas:
1. **Admin (`mock-sub-admin`)**: Full access to `/`, `/pdu/[id]`, `/admin`, and `/admin/audit`.
2. **NetOps Operator (`mock-sub-ops`)**: Member of `NetOps Team` (`group-netops`) — has `pdu_power` (including `PDU_REBOOT`) on `Edge Rack A1 PDU` and `outlet_power` on `Core Lab B2 PDU`.
3. **Individual User (`mock-sub-dev`)**: Has `outlet_power` only on outlets `#1` and `#2` of `Edge Rack A1 PDU`, and `viewer` (read-only) on `Core Lab B2 PDU`.

---

## 4. Swapping in Pocket ID (OIDC via Auth.js)

Authentication is abstracted behind `lib/session.ts` (`getSession()` returning `{ userId, email, name, isAdmin, teamIds }`):
1. Install `next-auth` (Auth.js v5) and configure the Pocket ID OIDC provider.
2. In `lib/session.ts`, replace the `azula_mock_user` cookie lookup with your Auth.js `auth()` session call.
3. Map the OIDC claims:
   - `userId` <- `token.sub`
   - `email` <- `token.email`
   - `name` <- `token.name`
   - `isAdmin` <- check OIDC `groups` claim for your admin group
   - `teamIds` <- query `pdu_mgmt.teams` where `external_group_id IN (claims.groups)` (already implemented in `lib/session.ts`)
4. Set `ENABLE_MOCK_AUTH="false"` in production.
