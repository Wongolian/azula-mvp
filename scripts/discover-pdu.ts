import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { eq } from "drizzle-orm";
import { db, pdus, pool, snmpCredentials } from "../db";
import {
  authFromCredential,
  runLiveSnmpDiscover,
  type LiveSnmpAuthConfig,
} from "../lib/snmp";

function printHelp() {
  console.log(`
Azula SNMPv3 PDU Discovery & Walk CLI (net-snmp)

Usage:
  npm run snmp:discover -- --ip <pdu-ip-in-db> [--root <oid>] [--save <file.json>]
  npm run snmp:discover -- --host <ip> --user <user> [--level authPriv --auth SHA --auth-pass <p> --priv DES --priv-pass <p>] [--root <oid>] [--save <file.json>]

Options:
  --ip <ip>           Look up PDU & encrypted credentials from Neon DB by IP
  --host <host>       Target PDU IP/FQDN when passing credentials directly
  --user <username>   SNMPv3 username
  --level <level>     noAuthNoPriv | authNoPriv | authPriv (default: authPriv)
  --auth <proto>      MD5 | SHA | SHA256 | SHA512 (default: SHA)
  --auth-pass <pass>  SNMPv3 auth passphrase
  --priv <proto>      DES | AES | AES256B | AES256R (default: AES)
  --priv-pass <pass>  SNMPv3 privacy passphrase
  --root <oid>        Optional OID subtree root to walk (defaults to detected enterprise MIB)
  --save <path>       Optional JSON output file for walked OIDs
  --help              Show this help message
`);
}

function parseArgs(argv: string[]): Record<string, string | boolean> {
  const args: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || Object.keys(args).length === 0) {
    printHelp();
    return;
  }

  const rootOid = typeof args.root === "string" ? args.root : null;
  const savePath = typeof args.save === "string" ? args.save : null;

  let targetHost = typeof args.host === "string" ? args.host : "";
  let auth: LiveSnmpAuthConfig | null = null;

  if (typeof args.ip === "string") {
    targetHost = args.ip;
    const [pdu] = await db
      .select()
      .from(pdus)
      .where(eq(pdus.ip, args.ip))
      .limit(1);
    if (!pdu) {
      throw new Error(`No PDU found in database with IP ${args.ip}`);
    }
    const [cred] = await db
      .select()
      .from(snmpCredentials)
      .where(eq(snmpCredentials.id, pdu.credentialId))
      .limit(1);
    if (!cred) {
      throw new Error(`No SNMP credential found for PDU ${pdu.name}`);
    }
    auth = authFromCredential(cred);
  } else {
    const user = typeof args.user === "string" ? args.user : "";
    if (!targetHost || !user) {
      printHelp();
      process.exit(1);
    }
    auth = {
      username: user,
      securityLevel: (typeof args.level === "string"
        ? args.level
        : "authPriv") as "noAuthNoPriv" | "authNoPriv" | "authPriv",
      authProtocol: typeof args.auth === "string" ? args.auth : "SHA",
      authKey: typeof args["auth-pass"] === "string" ? args["auth-pass"] : null,
      privProtocol: typeof args.priv === "string" ? args.priv : "AES",
      privKey: typeof args["priv-pass"] === "string" ? args["priv-pass"] : null,
    };
  }

  console.log(`Discovering ${targetHost} via SNMPv3...`);
  const discovery = await runLiveSnmpDiscover(targetHost, auth, rootOid);

  console.log("\n=== Discovery Summary ===");
  console.log(`Host:              ${discovery.targetHost}`);
  console.log(`Latency:           ${discovery.latencyMs} ms`);
  console.log(`sysObjectID:       ${discovery.sysObjectId ?? "N/A"}`);
  console.log(`Enterprise Root:   ${discovery.enterpriseRootOid ?? "N/A"}`);
  console.log(`Suggested Profile: ${discovery.suggestedProfile ?? "UNKNOWN (custom walk)"}`);
  console.log(`Model:             ${discovery.model ?? "N/A"}`);
  console.log(`Outlet Count:      ${discovery.outletCount ?? "N/A"}`);
  console.log(`sysName:           ${discovery.sysName ?? "N/A"}`);
  console.log(`sysLocation:       ${discovery.sysLocation ?? "N/A"}`);
  console.log(`sysDescr:          ${discovery.sysDescr ?? "N/A"}`);
  console.log(
    `Walked Subtree:    ${discovery.walkRootOid ?? "N/A"} (${discovery.walkEntries.length} OIDs)`
  );

  console.log("\n=== Sample Walked OIDs (first 25) ===");
  for (const entry of discovery.walkEntries.slice(0, 25)) {
    console.log(`  ${entry.oid} = [${entry.type}] ${entry.value}`);
  }

  if (savePath) {
    const abs = resolve(process.cwd(), savePath);
    writeFileSync(abs, JSON.stringify(discovery, null, 2) + "\n", "utf8");
    console.log(`\nSaved full discovery output to ${abs}`);
  }
}

main()
  .catch((err) => {
    console.error("Discovery failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    try {
      await pool.end();
    } catch {
      // Pool was never opened when --host/--user was used
    }
  });
