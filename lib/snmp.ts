import type { Pdu, SnmpCredential } from "@/db";
import { decryptSecret } from "./crypto";
import {
  detectProfileFromSysInfo,
  getVendorProfile,
  VENDOR_OID_PROFILES,
  type VendorOidProfile,
  type VendorOidProfileId,
} from "./snmp-profiles";

export { detectProfileFromSysInfo, getVendorProfile, VENDOR_OID_PROFILES };
export type { VendorOidProfile, VendorOidProfileId };

export type SnmpMode = "mock" | "live";
export type OutletPowerAction = "ON" | "OFF" | "REBOOT";
export type OutletStatusResult = "ON" | "OFF" | "UNKNOWN";
export type SnmpValueMap = Map<string, number | string | Buffer>;

export type LiveSnmpAuthConfig =
  | {
      snmpVersion: "v2c";
      community: string;
    }
  | {
      snmpVersion?: "v3";
      username: string;
      securityLevel: "noAuthNoPriv" | "authNoPriv" | "authPriv";
      authProtocol?: string | null;
      authKey?: string | null;
      privProtocol?: string | null;
      privKey?: string | null;
    };

export interface SnmpActionResult {
  mode: SnmpMode;
  targetHost: string;
  oid: string;
  action: string;
  resultingStatus?: OutletStatusResult;
  simulatedDelayMs?: number;
  warning?: string;
}

export interface SnmpProbeResult {
  mode: SnmpMode;
  targetHost: string;
  vendorOidProfile: string;
  latencyMs: number;
  sysDescr: string | null;
  sysObjectId: string | null;
  sysName: string | null;
  sysLocation: string | null;
  model: string | null;
  serial: string | null;
  outletCount: number | null;
}

export interface PolledOutletState {
  outletNumber: number;
  status: OutletStatusResult;
  label?: string;
}

export interface SnmpPollResult {
  mode: SnmpMode;
  targetHost: string;
  latencyMs: number;
  probe: SnmpProbeResult;
  outlets: PolledOutletState[];
  warning?: string;
}

export interface SnmpWalkEntry {
  oid: string;
  type: "number" | "string";
  value: number | string;
}

export interface SnmpDiscoverResult {
  mode: SnmpMode;
  targetHost: string;
  latencyMs: number;
  sysDescr: string | null;
  sysObjectId: string | null;
  sysName: string | null;
  sysLocation: string | null;
  enterpriseRootOid: string | null;
  suggestedProfile: VendorOidProfileId | null;
  model: string | null;
  serial: string | null;
  outletCount: number | null;
  walkRootOid: string | null;
  walkEntries: SnmpWalkEntry[];
}

export interface SnmpService {
  setOutletPower(
    pdu: Pdu,
    credential: SnmpCredential,
    outletNumber: number,
    action: OutletPowerAction
  ): Promise<SnmpActionResult>;
  rebootPdu(pdu: Pdu, credential: SnmpCredential): Promise<SnmpActionResult>;
  probePdu(
    targetHost: string,
    vendorOidProfile: string,
    credential: SnmpCredential,
    forceLive?: boolean
  ): Promise<SnmpProbeResult>;
  pollPduOutlets(
    pdu: Pdu,
    credential: SnmpCredential,
    existingOutlets?: Array<{ outletNumber: number; status: string; label?: string }>
  ): Promise<SnmpPollResult>;
  discoverPdu(
    targetHost: string,
    credential: SnmpCredential,
    walkRootOid?: string | null
  ): Promise<SnmpDiscoverResult>;
}

export const MIB2_OIDS = {
  sysDescr: "1.3.6.1.2.1.1.1.0",
  sysObjectID: "1.3.6.1.2.1.1.2.0",
  sysUpTime: "1.3.6.1.2.1.1.3.0",
  sysName: "1.3.6.1.2.1.1.5.0",
  sysLocation: "1.3.6.1.2.1.1.6.0",
} as const;

export function isVercelRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
}

/**
 * Resolves the effective SNMP execution mode.
 * Vercel deployments are strictly forced into "mock" mode regardless of SNMP_MODE
 * so no live UDP/161 traffic can ever be initiated from the hosted demo.
 * Missing or unrecognized SNMP_MODE values also fail safely into "mock".
 */
export function getSnmpMode(): SnmpMode {
  if (isVercelRuntime()) {
    return "mock";
  }
  return process.env.SNMP_MODE?.trim().toLowerCase() === "live"
    ? "live"
    : "mock";
}

export function assertLiveSnmpAllowed(): void {
  if (isVercelRuntime()) {
    throw new Error(
      "Live SNMP transport is disabled in the Vercel demo environment."
    );
  }
  if (getSnmpMode() !== "live") {
    throw new Error(
      "Live SNMP transport is disabled while SNMP_MODE is not set to live."
    );
  }
}

export function sanitizeSnmpText(
  value: string | null | undefined,
  maxLen = 120
): string | null {
  if (value === undefined || value === null) return null;
  const cleaned = value.replace(/[\x00-\x1F\x7F]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLen);
}

/**
 * Returns true if the PDU has a "Test" tag (case-insensitive), enabling
 * realistic interactive demo responses (success, warning, and fault states)
 * even when deployed on Vercel without private VLAN reachability.
 */
export function isTestSimulatedPdu(pdu: Pick<Pdu, "tags">): boolean {
  return (pdu.tags ?? []).some((t) => t.trim().toLowerCase() === "test");
}

function resolveTargetHost(pdu: Pdu): string {
  const host = pdu.ip ?? pdu.fqdn;
  if (!host) {
    throw new Error(`PDU ${pdu.id} has neither IP nor FQDN`);
  }
  return host;
}

export function authFromCredential(credential: SnmpCredential): LiveSnmpAuthConfig {
  if (credential.snmpVersion === "v2c") {
    return {
      snmpVersion: "v2c",
      community: credential.communityCiphertext
        ? decryptSecret(credential.communityCiphertext)
        : "",
    };
  }
  return {
    snmpVersion: "v3",
    username: credential.username,
    securityLevel: credential.securityLevel as "noAuthNoPriv" | "authNoPriv" | "authPriv",
    authProtocol: credential.authProtocol,
    authKey:
      credential.securityLevel !== "noAuthNoPriv" && credential.authCiphertext
        ? decryptSecret(credential.authCiphertext)
        : null,
    privProtocol: credential.privProtocol,
    privKey:
      credential.securityLevel === "authPriv" && credential.privCiphertext
        ? decryptSecret(credential.privCiphertext)
        : null,
  };
}

export function normalizeSnmpError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (
    msg.includes("0308010C") ||
    msg.includes("digital envelope routines::unsupported")
  ) {
    return new Error(
      "OpenSSL 3 rejected legacy cipher (likely SNMPv3 DES). Start Node with --openssl-legacy-provider (already configured in npm run dev / start / snmp:test) or switch the PDU to AES."
    );
  }
  if (msg.includes("RequestTimedOutError") || /timed\s*out/i.test(msg)) {
    return new Error(
      "PDU did not respond in time. Verify the device is powered on, reachable on UDP/161, and has matching SNMP credentials."
    );
  }
  if (
    /(UnsupportedSecurityLevel|WrongDigest|UnknownUserName|DecryptionError|NotInTimeWindow|authentication|bad password)/i.test(
      msg
    )
  ) {
    return new Error(
      "SNMP authentication failed. Verify the SNMP username, security level, and auth/privacy passwords."
    );
  }
  if (
    /(ENOTFOUND|EHOSTUNREACH|ENETUNREACH|ECONNREFUSED|getaddrinfo)/i.test(msg)
  ) {
    return new Error(
      "Unable to reach the PDU host on the network. Verify the hostname/IP address and firewall rules."
    );
  }
  if (
    /(AuthorizationError|NoAccess|NotWritable|NoCreation|read-only|not writable)/i.test(
      msg
    )
  ) {
    return new Error(
      "PDU rejected the command. Verify the SNMP account has read/write permissions on this unit."
    );
  }

  const sanitized = msg
    .replace(/\b1\.3\.6\.1(?:\.\d+)+\b/g, "device parameter")
    .replace(/\s{2,}/g, " ")
    .trim();
  return new Error(sanitized || "SNMP communication failed.");
}

export function buildProbeOids(vendorOidProfile: string): string[] {
  const profile = getVendorProfile(vendorOidProfile);
  const oids: string[] = [
    MIB2_OIDS.sysDescr,
    MIB2_OIDS.sysObjectID,
    MIB2_OIDS.sysName,
    MIB2_OIDS.sysLocation,
  ];
  if (profile.modelOid) oids.push(profile.modelOid);
  if (profile.serialOid) oids.push(profile.serialOid);
  if (profile.outletCountOid) oids.push(profile.outletCountOid);
  return oids;
}

export function buildPollOids(
  vendorOidProfile: string,
  outletCount: number
): string[] {
  const profile = getVendorProfile(vendorOidProfile);
  const count = Math.min(Math.max(outletCount, 1), 128);
  const oids: string[] = [];
  for (let n = 1; n <= count; n++) {
    oids.push(`${profile.outletStatusBaseOid}.${n}`);
    oids.push(`${profile.outletNameBaseOid}.${n}`);
  }
  return oids;
}

export function buildOutletSetCommand(
  vendorOidProfile: string,
  outletNumber: number,
  action: OutletPowerAction
): { oid: string; value: number; resultingStatus: OutletStatusResult } {
  const profile = getVendorProfile(vendorOidProfile);
  return {
    oid: `${profile.outletControlBaseOid}.${outletNumber}`,
    value: profile.values[action],
    resultingStatus: action === "OFF" ? "OFF" : "ON",
  };
}

export function buildPduRebootCommand(vendorOidProfile: string): {
  oid: string;
  value: number;
} {
  const profile = getVendorProfile(vendorOidProfile);
  return {
    oid: profile.pduRebootOid,
    value: profile.values.PDU_REBOOT,
  };
}

export function varbindToString(value: number | string | Buffer): string {
  const raw = Buffer.isBuffer(value)
    ? value.toString("utf8").replace(/\0+$/, "")
    : String(value);
  return sanitizeSnmpText(raw, 256) ?? "";
}

export function varbindToNumber(value: number | string | Buffer): number | null {
  if (typeof value === "number") return value;
  const parsed = Number(varbindToString(value));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseProbeValues(
  targetHost: string,
  vendorOidProfile: string,
  values: SnmpValueMap,
  latencyMs: number
): SnmpProbeResult {
  const profile = getVendorProfile(vendorOidProfile);
  const getStr = (oid?: string) => {
    if (!oid) return null;
    const raw = values.get(oid);
    return raw !== undefined ? varbindToString(raw) : null;
  };
  const getNum = (oid?: string) => {
    if (!oid) return null;
    const raw = values.get(oid);
    return raw !== undefined ? varbindToNumber(raw) : null;
  };

  return {
    mode: "live",
    targetHost,
    vendorOidProfile,
    latencyMs,
    sysDescr: getStr(MIB2_OIDS.sysDescr),
    sysObjectId: getStr(MIB2_OIDS.sysObjectID),
    sysName: getStr(MIB2_OIDS.sysName),
    sysLocation: getStr(MIB2_OIDS.sysLocation),
    model: getStr(profile.modelOid),
    serial: getStr(profile.serialOid),
    outletCount: getNum(profile.outletCountOid),
  };
}

export function parsePollValues(
  targetHost: string,
  vendorOidProfile: string,
  outletCount: number,
  values: SnmpValueMap,
  probe: SnmpProbeResult,
  latencyMs: number
): SnmpPollResult {
  const profile = getVendorProfile(vendorOidProfile);
  const count = Math.min(Math.max(outletCount, 1), 128);
  const polledOutlets: PolledOutletState[] = [];

  for (let n = 1; n <= count; n++) {
    const rawStatus = values.get(`${profile.outletStatusBaseOid}.${n}`);
    const numStatus = rawStatus !== undefined ? varbindToNumber(rawStatus) : null;
    let status: OutletStatusResult = "UNKNOWN";
    if (numStatus === profile.statusValues.ON) status = "ON";
    else if (numStatus === profile.statusValues.OFF) status = "OFF";

    const rawName = values.get(`${profile.outletNameBaseOid}.${n}`);
    const label = rawName !== undefined ? varbindToString(rawName) : undefined;

    polledOutlets.push({
      outletNumber: n,
      status,
      label: label && label.length > 0 ? label : undefined,
    });
  }

  return {
    mode: "live",
    targetHost,
    latencyMs,
    probe,
    outlets: polledOutlets,
  };
}

function openLiveSession(
  snmp: typeof import("net-snmp"),
  targetHost: string,
  auth: LiveSnmpAuthConfig
) {
  assertLiveSnmpAllowed();
  if (auth.snmpVersion === "v2c") {
    return snmp.createSession(targetHost, auth.community, {
      port: 161,
      retries: 1,
      timeout: 5000,
      version: snmp.Version2c,
    });
  }

  const securityLevelMap: Record<string, number> = {
    noAuthNoPriv: snmp.SecurityLevel.noAuthNoPriv,
    authNoPriv: snmp.SecurityLevel.authNoPriv,
    authPriv: snmp.SecurityLevel.authPriv,
  };

  const authProtocolMap: Record<string, number> = {
    MD5: snmp.AuthProtocols.md5,
    SHA: snmp.AuthProtocols.sha,
    SHA256: snmp.AuthProtocols.sha256,
    SHA512: snmp.AuthProtocols.sha512,
  };

  const privProtocolMap: Record<string, number> = {
    DES: snmp.PrivProtocols.des,
    AES: snmp.PrivProtocols.aes,
    AES256B: snmp.PrivProtocols.aes256b,
    AES256R: snmp.PrivProtocols.aes256r,
  };

  const user: import("net-snmp").V3User = {
    name: auth.username,
    level: securityLevelMap[auth.securityLevel] ?? snmp.SecurityLevel.noAuthNoPriv,
  };

  if (auth.securityLevel !== "noAuthNoPriv" && auth.authKey) {
    user.authProtocol =
      authProtocolMap[(auth.authProtocol ?? "SHA").toUpperCase()] ??
      snmp.AuthProtocols.sha;
    user.authKey = auth.authKey;
  }

  if (auth.securityLevel === "authPriv" && auth.privKey) {
    user.privProtocol =
      privProtocolMap[(auth.privProtocol ?? "AES").toUpperCase()] ??
      snmp.PrivProtocols.aes;
    user.privKey = auth.privKey;
  }

  return snmp.createV3Session(targetHost, user, {
    port: 161,
    retries: 1,
    timeout: 5000,
    version: snmp.Version3,
  });
}

export async function executeLiveSnmpGet(
  targetHost: string,
  auth: LiveSnmpAuthConfig,
  oids: string[]
): Promise<SnmpValueMap> {
  assertLiveSnmpAllowed();
  const snmp = await import("net-snmp");
  const session = openLiveSession(snmp, targetHost, auth);
  const results: SnmpValueMap = new Map();
  const BATCH_SIZE = 12;

  try {
    for (let i = 0; i < oids.length; i += BATCH_SIZE) {
      const batch = oids.slice(i, i + BATCH_SIZE);
      const varbinds = await new Promise<import("net-snmp").Varbind[]>(
        (resolve, reject) => {
          session.get(batch, (error, vbs) => {
            if (error) {
              reject(error);
              return;
            }
            resolve(vbs ?? []);
          });
        }
      );

      let batchSuccess = 0;
      const errors: string[] = [];
      for (const vb of varbinds) {
        if (snmp.isVarbindError(vb)) {
          errors.push(String(snmp.varbindError(vb)));
        } else {
          results.set(vb.oid, vb.value);
          batchSuccess++;
        }
      }

      if (batchSuccess === 0 && errors.length > 0) {
        throw new Error(
          `The PDU rejected the status read request (${errors[0]}). Verify the selected model profile and SNMP permissions.`
        );
      }
    }
    return results;
  } catch (err) {
    throw normalizeSnmpError(err);
  } finally {
    session.close();
  }
}

async function executeLiveSnmpSet(
  targetHost: string,
  auth: LiveSnmpAuthConfig,
  oid: string,
  integerValue: number
): Promise<void> {
  assertLiveSnmpAllowed();
  const snmp = await import("net-snmp");
  const session = openLiveSession(snmp, targetHost, auth);

  try {
    await new Promise<void>((resolve, reject) => {
      session.set(
        [
          {
            oid,
            type: snmp.ObjectType.Integer,
            value: integerValue,
          },
        ],
        (error, varbinds) => {
          if (error) {
            reject(error);
            return;
          }
          for (const vb of varbinds ?? []) {
            if (snmp.isVarbindError(vb)) {
              reject(
                new Error(
                  `The PDU rejected the power command (${snmp.varbindError(vb)}). Check SNMP write permissions.`
                )
              );
              return;
            }
          }
          resolve();
        }
      );
    });
  } catch (err) {
    throw normalizeSnmpError(err);
  } finally {
    session.close();
  }
}

export async function executeLiveSnmpSubtree(
  targetHost: string,
  auth: LiveSnmpAuthConfig,
  rootOid: string,
  maxVarbinds = 200
): Promise<Array<{ oid: string; value: number | string | Buffer }>> {
  assertLiveSnmpAllowed();
  const snmp = await import("net-snmp");
  const session = openLiveSession(snmp, targetHost, auth);
  const collected: Array<{ oid: string; value: number | string | Buffer }> = [];
  let closed = false;

  const safeClose = () => {
    if (!closed) {
      closed = true;
      try {
        session.close();
      } catch {
        // Ignore double-close
      }
    }
  };

  try {
    await new Promise<void>((resolve, reject) => {
      session.subtree(
        rootOid,
        20,
        (varbinds) => {
          for (const vb of varbinds) {
            if (collected.length >= maxVarbinds) {
              safeClose();
              resolve();
              return;
            }
            if (!snmp.isVarbindError(vb)) {
              collected.push({ oid: vb.oid, value: vb.value });
            }
          }
        },
        (error) => {
          if (closed) {
            resolve();
            return;
          }
          if (error) {
            reject(error);
            return;
          }
          resolve();
        }
      );
    });
    return collected;
  } catch (err) {
    throw normalizeSnmpError(err);
  } finally {
    safeClose();
  }
}

export async function runLiveSnmpDiscover(
  targetHost: string,
  auth: LiveSnmpAuthConfig,
  walkRootOid?: string | null
): Promise<SnmpDiscoverResult> {
  const started = Date.now();
  const baseValues = await executeLiveSnmpGet(targetHost, auth, [
    MIB2_OIDS.sysDescr,
    MIB2_OIDS.sysObjectID,
    MIB2_OIDS.sysName,
    MIB2_OIDS.sysLocation,
  ]);

  const rawDescr = baseValues.get(MIB2_OIDS.sysDescr);
  const rawObjId = baseValues.get(MIB2_OIDS.sysObjectID);
  const rawName = baseValues.get(MIB2_OIDS.sysName);
  const rawLoc = baseValues.get(MIB2_OIDS.sysLocation);

  const sysDescr = rawDescr !== undefined ? varbindToString(rawDescr) : null;
  const sysObjectId = rawObjId !== undefined ? varbindToString(rawObjId) : null;
  const sysName = rawName !== undefined ? varbindToString(rawName) : null;
  const sysLocation = rawLoc !== undefined ? varbindToString(rawLoc) : null;

  const enterpriseMatch = sysObjectId?.match(/^(1\.3\.6\.1\.4\.1\.\d+)/);
  const enterpriseRootOid = enterpriseMatch ? enterpriseMatch[1] : null;
  const suggestedProfile = detectProfileFromSysInfo(sysObjectId, sysDescr);

  let model: string | null = null;
  let serial: string | null = null;
  let outletCount: number | null = null;
  let effectiveWalkRoot = walkRootOid?.trim() || null;

  if (suggestedProfile) {
    const profile = getVendorProfile(suggestedProfile);
    if (!effectiveWalkRoot) {
      effectiveWalkRoot = profile.enterpriseOidPrefix;
    }
    try {
      const probe = await runLiveSnmpProbe(targetHost, suggestedProfile, auth);
      model = probe.model;
      serial = probe.serial;
      outletCount = probe.outletCount;
    } catch {
      // Optional probe fields may differ on unverified firmware; walk still proceeds.
    }
  } else if (!effectiveWalkRoot) {
    effectiveWalkRoot = enterpriseRootOid ?? "1.3.6.1.4.1";
  }

  let walkEntries: SnmpWalkEntry[] = [];
  if (effectiveWalkRoot) {
    const serialOid = suggestedProfile
      ? getVendorProfile(suggestedProfile).serialOid
      : undefined;
    const walked = await executeLiveSnmpSubtree(
      targetHost,
      auth,
      effectiveWalkRoot,
      200
    );
    walkEntries = walked.map((entry) => {
      if (typeof entry.value === "number") {
        return { oid: entry.oid, type: "number", value: entry.value };
      }
      const strVal =
        serialOid && entry.oid === serialOid
          ? "REDACTED-SERIAL"
          : varbindToString(entry.value);
      return { oid: entry.oid, type: "string", value: strVal };
    });
  }

  return {
    mode: "live",
    targetHost,
    latencyMs: Date.now() - started,
    sysDescr,
    sysObjectId,
    sysName,
    sysLocation,
    enterpriseRootOid,
    suggestedProfile,
    model,
    serial: serial ? "REDACTED-SERIAL" : null,
    outletCount,
    walkRootOid: effectiveWalkRoot,
    walkEntries,
  };
}

export async function runLiveSnmpProbe(
  targetHost: string,
  vendorOidProfile: string,
  auth: LiveSnmpAuthConfig
): Promise<SnmpProbeResult> {
  assertLiveSnmpAllowed();
  const started = Date.now();
  const oids = buildProbeOids(vendorOidProfile);
  const values = await executeLiveSnmpGet(targetHost, auth, oids);
  return parseProbeValues(targetHost, vendorOidProfile, values, Date.now() - started);
}

export async function runLiveSnmpPoll(
  targetHost: string,
  vendorOidProfile: string,
  outletCount: number,
  auth: LiveSnmpAuthConfig
): Promise<SnmpPollResult> {
  assertLiveSnmpAllowed();
  const started = Date.now();
  const probe = await runLiveSnmpProbe(targetHost, vendorOidProfile, auth);
  const oids = buildPollOids(vendorOidProfile, outletCount);
  const values = await executeLiveSnmpGet(targetHost, auth, oids);
  return parsePollValues(
    targetHost,
    vendorOidProfile,
    outletCount,
    values,
    probe,
    Date.now() - started
  );
}

export async function runLiveSnmpOutletAction(
  targetHost: string,
  vendorOidProfile: string,
  outletNumber: number,
  action: OutletPowerAction,
  auth: LiveSnmpAuthConfig
): Promise<SnmpActionResult> {
  assertLiveSnmpAllowed();
  const cmd = buildOutletSetCommand(vendorOidProfile, outletNumber, action);
  await executeLiveSnmpSet(targetHost, auth, cmd.oid, cmd.value);
  return {
    mode: "live",
    targetHost,
    oid: cmd.oid,
    action: `OUTLET_${action}`,
    resultingStatus: cmd.resultingStatus,
  };
}

/**
 * Mode-aware SNMP probe helper for admin test & onboarding verification.
 * Returns a realistic simulated probe when in mock mode or on Vercel.
 */
export async function runSnmpProbe(
  targetHost: string,
  vendorOidProfile: string,
  auth: LiveSnmpAuthConfig,
  expectedModel?: string | null
): Promise<SnmpProbeResult> {
  if (getSnmpMode() === "mock") {
    await new Promise((r) => setTimeout(r, 75));
    return {
      mode: "mock",
      targetHost,
      vendorOidProfile,
      latencyMs: 75,
      sysDescr: `Simulated ${vendorOidProfile.toUpperCase()} Switched Rack PDU (Mock Mode)`,
      sysObjectId: getVendorProfile(vendorOidProfile).enterpriseOidPrefix,
      sysName: targetHost,
      sysLocation: "Simulated Lab Rack",
      model: expectedModel ?? (vendorOidProfile === "apc" ? "AP7900B" : `${vendorOidProfile.toUpperCase()} PDU`),
      serial: "MOCK-SN-0001",
      outletCount: null,
    };
  }
  return runLiveSnmpProbe(targetHost, vendorOidProfile, auth);
}

/**
 * Mode-aware SNMP discovery helper for admin MIB walk & onboarding.
 * Returns a safe simulated walk when in mock mode or on Vercel.
 */
export async function runSnmpDiscover(
  targetHost: string,
  auth: LiveSnmpAuthConfig,
  walkRootOid?: string | null
): Promise<SnmpDiscoverResult> {
  if (getSnmpMode() === "mock") {
    await new Promise((r) => setTimeout(r, 110));
    const profile = getVendorProfile("apc");
    const effectiveWalkRoot = walkRootOid?.trim() || profile.enterpriseOidPrefix;
    return {
      mode: "mock",
      targetHost,
      latencyMs: 110,
      sysDescr: "Simulated APC Switched Rack PDU (Mock Mode — no physical device contacted)",
      sysObjectId: profile.enterpriseOidPrefix,
      sysName: targetHost,
      sysLocation: "Simulated Demo Rack",
      enterpriseRootOid: profile.enterpriseOidPrefix,
      suggestedProfile: "apc",
      model: "AP7900B",
      serial: "MOCK-SN-0001",
      outletCount: 8,
      walkRootOid: effectiveWalkRoot,
      walkEntries: [
        { oid: MIB2_OIDS.sysDescr, type: "string", value: "Simulated APC Switched Rack PDU (Mock Mode)" },
        { oid: MIB2_OIDS.sysName, type: "string", value: targetHost },
        { oid: profile.modelOid ?? `${profile.enterpriseOidPrefix}.1`, type: "string", value: "AP7900B" },
        { oid: profile.outletCountOid ?? `${profile.enterpriseOidPrefix}.2`, type: "number", value: 8 },
      ],
    };
  }
  return runLiveSnmpDiscover(targetHost, auth, walkRootOid);
}

export const snmpService: SnmpService = {
  async setOutletPower(pdu, credential, outletNumber, action) {
    const mode = getSnmpMode();
    const targetHost = resolveTargetHost(pdu);
    const cmd = buildOutletSetCommand(pdu.vendorOidProfile, outletNumber, action);

    if (isTestSimulatedPdu(pdu)) {
      await new Promise((r) => setTimeout(r, 320));
      if (outletNumber === 8 || outletNumber === 24) {
        throw new Error(
          "PDU rejected the power command (outlet is hardware-locked or unresponsive on the unit)."
        );
      }
      const warning =
        outletNumber === 7 || outletNumber === 23
          ? "Outlet responded slowly (1,420ms) — check management VLAN latency."
          : undefined;
      return {
        mode: "mock",
        targetHost,
        oid: cmd.oid,
        action: `OUTLET_${action}`,
        resultingStatus: cmd.resultingStatus,
        simulatedDelayMs: 320,
        warning,
      };
    }

    if (mode === "mock") {
      await new Promise((r) => setTimeout(r, 80));
      return {
        mode,
        targetHost,
        oid: cmd.oid,
        action: `OUTLET_${action}`,
        resultingStatus: cmd.resultingStatus,
        simulatedDelayMs: 80,
      };
    }

    return runLiveSnmpOutletAction(
      targetHost,
      pdu.vendorOidProfile,
      outletNumber,
      action,
      authFromCredential(credential)
    );
  },

  async rebootPdu(pdu, credential) {
    const mode = getSnmpMode();
    const targetHost = resolveTargetHost(pdu);
    const cmd = buildPduRebootCommand(pdu.vendorOidProfile);

    if (isTestSimulatedPdu(pdu)) {
      await new Promise((r) => setTimeout(r, 420));
      return {
        mode: "mock",
        targetHost,
        oid: cmd.oid,
        action: "PDU_REBOOT",
        simulatedDelayMs: 420,
        warning:
          "PDU reboot acknowledged — outlets will cycle over the next 15 seconds.",
      };
    }

    if (mode === "mock") {
      await new Promise((r) => setTimeout(r, 120));
      return {
        mode,
        targetHost,
        oid: cmd.oid,
        action: "PDU_REBOOT",
        simulatedDelayMs: 120,
      };
    }

    await executeLiveSnmpSet(
      targetHost,
      authFromCredential(credential),
      cmd.oid,
      cmd.value
    );
    return {
      mode,
      targetHost,
      oid: cmd.oid,
      action: "PDU_REBOOT",
    };
  },

  async probePdu(targetHost, vendorOidProfile, credential, forceLive = false) {
    const mode = forceLive && !isVercelRuntime() && getSnmpMode() === "live"
      ? "live"
      : getSnmpMode();
    if (mode === "mock") {
      await new Promise((r) => setTimeout(r, 60));
      return {
        mode: "mock",
        targetHost,
        vendorOidProfile,
        latencyMs: 60,
        sysDescr: `Simulated ${vendorOidProfile.toUpperCase()} Switched Rack PDU (Mock Mode)`,
        sysObjectId: null,
        sysName: targetHost,
        sysLocation: "Simulated Lab Rack",
        model:
          vendorOidProfile === "apc"
            ? "AP7900B (Mock)"
            : `${vendorOidProfile.toUpperCase()} PDU (Mock)`,
        serial: "MOCK-SN-0001",
        outletCount: 8,
      };
    }

    return runLiveSnmpProbe(
      targetHost,
      vendorOidProfile,
      authFromCredential(credential)
    );
  },

  async pollPduOutlets(pdu, credential, existingOutlets = []) {
    const mode = getSnmpMode();
    const targetHost = resolveTargetHost(pdu);
    const existingByNum = new Map(
      existingOutlets.map((o) => [o.outletNumber, o])
    );

    if (isTestSimulatedPdu(pdu)) {
      await new Promise((r) => setTimeout(r, 380));
      const probe: SnmpProbeResult = {
        mode: "mock",
        targetHost,
        vendorOidProfile: pdu.vendorOidProfile,
        latencyMs: 380,
        sysDescr: `${pdu.model ?? "PDU"} Demo Simulation`,
        sysObjectId: null,
        sysName: pdu.fqdn ?? pdu.name,
        sysLocation: pdu.location,
        model: pdu.model,
        serial: "DEMO-TEST-UNIT",
        outletCount: pdu.outletCount,
      };
      const simulatedOutlets: PolledOutletState[] = Array.from(
        { length: pdu.outletCount },
        (_, idx) => {
          const n = idx + 1;
          const prevStatus = existingByNum.get(n)?.status;
          const status: OutletStatusResult =
            prevStatus === "ON" || prevStatus === "OFF"
              ? prevStatus
              : n % 3 === 0
                ? "OFF"
                : "ON";
          return {
            outletNumber: n,
            status,
          };
        }
      );
      return {
        mode: "mock",
        targetHost,
        latencyMs: 380,
        probe,
        outlets: simulatedOutlets,
        warning:
          "High SNMP latency detected on 1 outlet during poll — verify management VLAN.",
      };
    }

    if (mode === "mock") {
      await new Promise((r) => setTimeout(r, 70));
      const probe: SnmpProbeResult = {
        mode: "mock",
        targetHost,
        vendorOidProfile: pdu.vendorOidProfile,
        latencyMs: 70,
        sysDescr: `${pdu.model ?? pdu.vendorOidProfile.toUpperCase()} Switched Rack PDU (Mock Mode)`,
        sysObjectId: null,
        sysName: pdu.fqdn ?? pdu.name,
        sysLocation: pdu.location,
        model: pdu.model,
        serial: "MOCK-SN-0001",
        outletCount: pdu.outletCount,
      };
      const mockOutlets: PolledOutletState[] = Array.from(
        { length: pdu.outletCount },
        (_, idx) => {
          const n = idx + 1;
          const prevStatus = existingByNum.get(n)?.status;
          const status: OutletStatusResult =
            prevStatus === "ON" || prevStatus === "OFF" ? prevStatus : "ON";
          return {
            outletNumber: n,
            status,
          };
        }
      );
      return {
        mode: "mock",
        targetHost,
        latencyMs: 70,
        probe,
        outlets: mockOutlets,
      };
    }

    return runLiveSnmpPoll(
      targetHost,
      pdu.vendorOidProfile,
      pdu.outletCount,
      authFromCredential(credential)
    );
  },

  async discoverPdu(targetHost, credential, walkRootOid) {
    return runSnmpDiscover(
      targetHost,
      authFromCredential(credential),
      walkRootOid
    );
  },
};
