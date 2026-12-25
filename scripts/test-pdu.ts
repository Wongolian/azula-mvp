import {
  runLiveSnmpOutletAction,
  runLiveSnmpPoll,
  type LiveSnmpAuthConfig,
  type OutletPowerAction,
} from "../lib/snmp";

function printHelp() {
  console.log(`
Azula SNMPv3 PDU Diagnostic CLI (net-snmp)

Usage:
  npm run snmp:test -- --host <ip-or-fqdn> --user <snmpv3-user> [options]

Options:
  --host <host>         Target PDU IP or FQDN (e.g. 192.168.1.133)
  --vendor <profile>    apc | raritan | eaton | cyberpower (default: apc)
  --user <username>     SNMPv3 USM username
  --level <secLevel>    noAuthNoPriv | authNoPriv | authPriv (default: authPriv)
  --auth <proto>        MD5 | SHA | SHA256 | SHA512 (default: SHA)
  --auth-pass <pass>    SNMPv3 auth passphrase
  --priv <proto>        DES | AES | AES256B | AES256R (default: AES)
  --priv-pass <pass>    SNMPv3 privacy passphrase
  --action <action>     probe | on | off | reboot (default: probe)
  --outlet <number>     Outlet number 1-128 (required for on|off|reboot)
  --outlets <count>     Number of outlets to poll in probe mode (default: 8)
  --help                Show this help message

Example (APC AP7900B):
  npm run snmp:test -- --host 192.168.1.133 --user apc --level authPriv --auth SHA --auth-pass "myAuthPass" --priv AES --priv-pass "myPrivPass" --action probe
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
    process.exit(0);
  }

  const host = typeof args.host === "string" ? args.host : "";
  const user = typeof args.user === "string" ? args.user : "";
  const vendor = typeof args.vendor === "string" ? args.vendor : "apc";
  const level = (
    typeof args.level === "string" ? args.level : "authPriv"
  ) as "noAuthNoPriv" | "authNoPriv" | "authPriv";
  const authProto = typeof args.auth === "string" ? args.auth : "SHA";
  const authPass = typeof args["auth-pass"] === "string" ? args["auth-pass"] : null;
  const privProto = typeof args.priv === "string" ? args.priv : "AES";
  const privPass = typeof args["priv-pass"] === "string" ? args["priv-pass"] : null;
  const action = (typeof args.action === "string" ? args.action : "probe").toLowerCase();
  const outletCount = typeof args.outlets === "string" ? Number(args.outlets) : 8;
  const outletNum = typeof args.outlet === "string" ? Number(args.outlet) : NaN;

  if (!host || !user) {
    console.error("Error: --host and --user are required.\n");
    printHelp();
    process.exit(1);
  }

  if (level !== "noAuthNoPriv" && !authPass) {
    console.error(`Error: --auth-pass is required for security level '${level}'.`);
    process.exit(1);
  }
  if (level === "authPriv" && !privPass) {
    console.error("Error: --priv-pass is required for security level 'authPriv'.");
    process.exit(1);
  }

  const authConfig: LiveSnmpAuthConfig = {
    username: user,
    securityLevel: level,
    authProtocol: authProto,
    authKey: authPass,
    privProtocol: privProto,
    privKey: privPass,
  };

  if (action === "probe") {
    console.log(`Polling ${host} (${vendor}, SNMPv3 ${level})...`);
    const result = await runLiveSnmpPoll(host, vendor, outletCount, authConfig);
    console.log("\n=== PDU System Info ===");
    console.log(`Host:         ${result.targetHost}`);
    console.log(`Latency:      ${result.latencyMs} ms`);
    console.log(`Model:        ${result.probe.model ?? "N/A"}`);
    console.log(`Serial:       ${result.probe.serial ?? "N/A"}`);
    console.log(`Outlet Count: ${result.probe.outletCount ?? "N/A"}`);
    console.log(`sysName:      ${result.probe.sysName ?? "N/A"}`);
    console.log(`sysLocation:  ${result.probe.sysLocation ?? "N/A"}`);
    console.log(`sysDescr:     ${result.probe.sysDescr ?? "N/A"}`);

    console.log("\n=== Outlets ===");
    for (const o of result.outlets) {
      console.log(
        `  #${String(o.outletNumber).padStart(2, "0")} | ${o.status.padEnd(7)} | ${o.label ?? ""}`
      );
    }
    return;
  }

  if (action === "on" || action === "off" || action === "reboot") {
    if (!Number.isInteger(outletNum) || outletNum < 1 || outletNum > 128) {
      console.error("Error: --outlet <1-128> is required for on/off/reboot actions.");
      process.exit(1);
    }
    const powerAction = action.toUpperCase() as OutletPowerAction;
    console.log(`Sending ${powerAction} to ${host} outlet #${outletNum}...`);
    const res = await runLiveSnmpOutletAction(
      host,
      vendor,
      outletNum,
      powerAction,
      authConfig
    );
    console.log("Success:", res);
    return;
  }

  console.error(`Unknown --action '${action}'. Expected probe, on, off, or reboot.`);
  process.exit(1);
}

main().catch((err) => {
  console.error("SNMPv3 Error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
