# ⚡ Azula PDU Control

A web console for managing switched rack PDUs and controlling individual outlets over **SNMPv2c/v3**.

## ✨ What It Does

- 🔌 **Outlet & PDU Control** — Power ON, OFF, reboot, and poll outlets individually or in batches (up to 50 outlets at once).
- 🛡️ **Role-Based Access (RBAC)** — Scoped `viewer`, `outlet_power`, and `pdu_power` permissions across users and teams.
- 🔐 **Encrypted Credentials** — Encrypts SNMPv2c communities and SNMPv3 auth/priv passwords at rest with **AES-256-GCM**.
- 🧪 **Simulated Demo Mode** — Runs safely in mock mode on Vercel with `Test`-tagged PDUs that simulate latency, warnings, and hardware faults.
- 📜 **Audit Trail & CSV Exports** — Records power actions, admin changes, and CSV exports (`ADMIN_CSV_EXPORT`) with formula-injection protection.
- 🎨 **Hardware Console UI** — Server-paginated inventory for 4,000+ outlets, interactive rack strip LED map, docked inspectors, and dark/light mode.

## 🧱 Tech Stack

- **Framework:** Next.js 16 (App Router) · React 19 · TypeScript
- **Styling:** Tailwind CSS v4 · Lucide Icons · DM Sans
- **Database:** Neon PostgreSQL (`pdu_mgmt` schema) · Drizzle ORM
- **SNMP & Validation:** `net-snmp` · Zod v4
