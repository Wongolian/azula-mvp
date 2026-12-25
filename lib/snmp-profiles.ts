export const VENDOR_PROFILE_IDS = [
  "apc",
  "apc_rpdu2",
  "chatsworth",
  "cyberpower",
  "dli",
  "enconnex",
  "infrapower",
  "panduit",
  "raritan",
  "servertech_sentry3",
  "servertech_sentry4",
  "tripplite_lx",
  "eaton",
] as const;

export type VendorOidProfileId = (typeof VENDOR_PROFILE_IDS)[number];

export interface VendorOidProfile {
  id: VendorOidProfileId;
  manufacturer: string;
  displayName: string;
  models: string[];
  enterpriseOidPrefix: string;
  verified: boolean;
  outletControlBaseOid: string;
  outletStatusBaseOid: string;
  outletNameBaseOid: string;
  pduRebootOid: string;
  modelOid?: string;
  serialOid?: string;
  outletCountOid?: string;
  values: { ON: number; OFF: number; REBOOT: number; PDU_REBOOT: number };
  statusValues: { ON: number; OFF: number };
}

export const VENDOR_OID_PROFILES: Record<VendorOidProfileId, VendorOidProfile> = {
  apc: {
    id: "apc",
    manufacturer: "APC",
    displayName: "APC PowerNet rPDU (NMC2 / 7900 / 8900)",
    models: ["AP7900B", "AP8932", "AP8962"],
    enterpriseOidPrefix: "1.3.6.1.4.1.318.1.1.12",
    verified: true,
    outletControlBaseOid: "1.3.6.1.4.1.318.1.1.12.3.3.1.1.4",
    outletStatusBaseOid: "1.3.6.1.4.1.318.1.1.12.3.5.1.1.4",
    outletNameBaseOid: "1.3.6.1.4.1.318.1.1.12.3.5.1.1.2",
    pduRebootOid: "1.3.6.1.4.1.318.1.1.12.3.1.1.0",
    modelOid: "1.3.6.1.4.1.318.1.1.12.1.5.0",
    serialOid: "1.3.6.1.4.1.318.1.1.12.1.6.0",
    outletCountOid: "1.3.6.1.4.1.318.1.1.12.3.1.3.0",
    values: { ON: 1, OFF: 2, REBOOT: 3, PDU_REBOOT: 3 },
    statusValues: { ON: 1, OFF: 2 },
  },
  apc_rpdu2: {
    id: "apc_rpdu2",
    manufacturer: "APC",
    displayName: "APC PowerNet rPDU2 (NMC3 / 9000 Series)",
    models: ["APDU9953"],
    enterpriseOidPrefix: "1.3.6.1.4.1.318.1.1.26",
    verified: false,
    outletControlBaseOid: "1.3.6.1.4.1.318.1.1.26.9.2.4.1.5",
    outletStatusBaseOid: "1.3.6.1.4.1.318.1.1.26.9.2.3.1.5",
    outletNameBaseOid: "1.3.6.1.4.1.318.1.1.26.9.2.3.1.3",
    pduRebootOid: "1.3.6.1.4.1.318.1.1.26.4.1.1.10.1",
    modelOid: "1.3.6.1.4.1.318.1.1.26.2.1.8.1",
    serialOid: "1.3.6.1.4.1.318.1.1.26.2.1.9.1",
    outletCountOid: "1.3.6.1.4.1.318.1.1.26.9.1.1.2.1",
    values: { ON: 1, OFF: 2, REBOOT: 3, PDU_REBOOT: 3 },
    statusValues: { ON: 2, OFF: 1 },
  },
  chatsworth: {
    id: "chatsworth",
    manufacturer: "Chatsworth",
    displayName: "Chatsworth eConnect (CPI-ECONNECT-MIB)",
    models: ["EA-5001-E", "P5-1A1A5"],
    enterpriseOidPrefix: "1.3.6.1.4.1.30932.1.10",
    verified: false,
    outletControlBaseOid: "1.3.6.1.4.1.30932.1.10.1.3.110.1.7.1",
    outletStatusBaseOid: "1.3.6.1.4.1.30932.1.10.1.3.110.1.6.1",
    outletNameBaseOid: "1.3.6.1.4.1.30932.1.10.1.3.110.1.2.1",
    pduRebootOid: "1.3.6.1.4.1.30932.1.10.1.1.1.10.0",
    values: { ON: 1, OFF: 2, REBOOT: 3, PDU_REBOOT: 3 },
    statusValues: { ON: 1, OFF: 2 },
  },
  cyberpower: {
    id: "cyberpower",
    manufacturer: "CyberPower",
    displayName: "CyberPower CPS-MIB",
    models: ["PDU 41003"],
    enterpriseOidPrefix: "1.3.6.1.4.1.3808.1.1.3",
    verified: false,
    outletControlBaseOid: "1.3.6.1.4.1.3808.1.1.3.3.3.1.1.4",
    outletStatusBaseOid: "1.3.6.1.4.1.3808.1.1.3.3.5.1.1.4",
    outletNameBaseOid: "1.3.6.1.4.1.3808.1.1.3.3.5.1.1.2",
    pduRebootOid: "1.3.6.1.4.1.3808.1.1.3.3.1.1.0",
    modelOid: "1.3.6.1.4.1.3808.1.1.3.1.5.0",
    serialOid: "1.3.6.1.4.1.3808.1.1.3.1.6.0",
    outletCountOid: "1.3.6.1.4.1.3808.1.1.3.3.1.3.0",
    values: { ON: 1, OFF: 2, REBOOT: 3, PDU_REBOOT: 3 },
    statusValues: { ON: 1, OFF: 2 },
  },
  dli: {
    id: "dli",
    manufacturer: "Digital Loggers",
    displayName: "Digital Loggers DLI-MIB",
    models: ["DLI LPC9"],
    enterpriseOidPrefix: "1.3.6.1.4.1.45740.1.2",
    verified: false,
    outletControlBaseOid: "1.3.6.1.4.1.45740.1.2.2.1.3",
    outletStatusBaseOid: "1.3.6.1.4.1.45740.1.2.2.1.2",
    outletNameBaseOid: "1.3.6.1.4.1.45740.1.2.2.1.1",
    pduRebootOid: "1.3.6.1.4.1.45740.1.2.1.1.0",
    values: { ON: 1, OFF: 0, REBOOT: 2, PDU_REBOOT: 2 },
    statusValues: { ON: 1, OFF: 0 },
  },
  enconnex: {
    id: "enconnex",
    manufacturer: "ENCONNEX",
    displayName: "ENCONNEX PDU MIB",
    models: ["ECX-SV1120040-N"],
    enterpriseOidPrefix: "1.3.6.1.4.1.51053",
    verified: false,
    outletControlBaseOid: "1.3.6.1.4.1.51053.1.1.3.1.4",
    outletStatusBaseOid: "1.3.6.1.4.1.51053.1.1.3.1.3",
    outletNameBaseOid: "1.3.6.1.4.1.51053.1.1.3.1.2",
    pduRebootOid: "1.3.6.1.4.1.51053.1.1.1.5.0",
    values: { ON: 1, OFF: 2, REBOOT: 3, PDU_REBOOT: 3 },
    statusValues: { ON: 1, OFF: 2 },
  },
  infrapower: {
    id: "infrapower",
    manufacturer: "InfraPower",
    displayName: "InfraPower Austin Hughes",
    models: ["PPS-02-S"],
    enterpriseOidPrefix: "1.3.6.1.4.1.21695",
    verified: false,
    outletControlBaseOid: "1.3.6.1.4.1.21695.1.10.7.3.1.4",
    outletStatusBaseOid: "1.3.6.1.4.1.21695.1.10.7.3.1.3",
    outletNameBaseOid: "1.3.6.1.4.1.21695.1.10.7.3.1.2",
    pduRebootOid: "1.3.6.1.4.1.21695.1.10.7.1.5.0",
    values: { ON: 1, OFF: 0, REBOOT: 2, PDU_REBOOT: 2 },
    statusValues: { ON: 1, OFF: 0 },
  },
  panduit: {
    id: "panduit",
    manufacturer: "Panduit",
    displayName: "Panduit G5/G6 PDU MIB",
    models: ["G5/G6 Series"],
    enterpriseOidPrefix: "1.3.6.1.4.1.19536.10.1",
    verified: false,
    outletControlBaseOid: "1.3.6.1.4.1.19536.10.1.5.2.1.4.1",
    outletStatusBaseOid: "1.3.6.1.4.1.19536.10.1.5.2.1.3.1",
    outletNameBaseOid: "1.3.6.1.4.1.19536.10.1.5.2.1.2.1",
    pduRebootOid: "1.3.6.1.4.1.19536.10.1.1.1.5.0",
    values: { ON: 1, OFF: 2, REBOOT: 3, PDU_REBOOT: 3 },
    statusValues: { ON: 1, OFF: 2 },
  },
  servertech_sentry3: {
    id: "servertech_sentry3",
    manufacturer: "Server Technology",
    displayName: "Server Technology Sentry3",
    models: ["C1S42CA-DFME2700", "C2WG36TE-DQME2M66"],
    enterpriseOidPrefix: "1.3.6.1.4.1.1718.3",
    verified: false,
    outletControlBaseOid: "1.3.6.1.4.1.1718.3.2.3.1.11.1.1",
    outletStatusBaseOid: "1.3.6.1.4.1.1718.3.2.3.1.5.1.1",
    outletNameBaseOid: "1.3.6.1.4.1.1718.3.2.3.1.3.1.1",
    pduRebootOid: "1.3.6.1.4.1.1718.3.2.1.1.11.1",
    values: { ON: 1, OFF: 2, REBOOT: 3, PDU_REBOOT: 3 },
    statusValues: { ON: 1, OFF: 0 },
  },
  servertech_sentry4: {
    id: "servertech_sentry4",
    manufacturer: "Server Technology",
    displayName: "Server Technology Sentry4 (PRO3X)",
    models: ["PRO3X-C3WG36RL-DFJE2MT2"],
    enterpriseOidPrefix: "1.3.6.1.4.1.1718.4",
    verified: false,
    outletControlBaseOid: "1.3.6.1.4.1.1718.4.1.8.5.1.2.1.1",
    outletStatusBaseOid: "1.3.6.1.4.1.1718.4.1.8.3.1.1.1.1",
    outletNameBaseOid: "1.3.6.1.4.1.1718.4.1.8.2.1.3.1.1",
    pduRebootOid: "1.3.6.1.4.1.1718.4.1.3.5.1.2.1",
    values: { ON: 1, OFF: 2, REBOOT: 3, PDU_REBOOT: 3 },
    statusValues: { ON: 1, OFF: 0 },
  },
  tripplite_lx: {
    id: "tripplite_lx",
    manufacturer: "Tripp Lite / Eaton",
    displayName: "Tripp Lite LX Platform (TRIPPLITE-MIB)",
    models: ["PDU15NETLX", "PDUMH15NET2LX", "PDUMVR30HVNETLX"],
    enterpriseOidPrefix: "1.3.6.1.4.1.850.1.1",
    verified: false,
    outletControlBaseOid: "1.3.6.1.4.1.850.1.1.3.2.3.3.1.1.4",
    outletStatusBaseOid: "1.3.6.1.4.1.850.1.1.3.2.3.3.1.1.2",
    outletNameBaseOid: "1.3.6.1.4.1.850.1.1.3.2.3.3.1.1.3",
    pduRebootOid: "1.3.6.1.4.1.850.1.1.3.2.1.1.1.6.1",
    values: { ON: 2, OFF: 1, REBOOT: 3, PDU_REBOOT: 3 },
    statusValues: { ON: 2, OFF: 1 },
  },
  eaton: {
    id: "eaton",
    manufacturer: "Eaton",
    displayName: "Eaton ePDU G3/G4",
    models: ["ePDU G3", "ePDU G4"],
    enterpriseOidPrefix: "1.3.6.1.4.1.534.6.6.7",
    verified: false,
    outletControlBaseOid: "1.3.6.1.4.1.534.6.6.7.6.6.1.3.0",
    outletStatusBaseOid: "1.3.6.1.4.1.534.6.6.7.6.6.1.2.0",
    outletNameBaseOid: "1.3.6.1.4.1.534.6.6.7.6.1.1.3.0",
    pduRebootOid: "1.3.6.1.4.1.534.6.6.7.1.2.1.2.0",
    values: { ON: 1, OFF: 0, REBOOT: 2, PDU_REBOOT: 2 },
    statusValues: { ON: 1, OFF: 0 },
  },
  raritan: {
    id: "raritan",
    manufacturer: "Raritan",
    displayName: "Raritan PX2/PX3 (PDU2-MIB)",
    models: ["PX2", "PX3"],
    enterpriseOidPrefix: "1.3.6.1.4.1.13742.6",
    verified: false,
    outletControlBaseOid: "1.3.6.1.4.1.13742.6.4.1.2.1.2.1",
    outletStatusBaseOid: "1.3.6.1.4.1.13742.6.4.1.2.1.3.1",
    outletNameBaseOid: "1.3.6.1.4.1.13742.6.3.5.3.1.3.1",
    pduRebootOid: "1.3.6.1.4.1.13742.6.4.1.1.1.2.1",
    values: { ON: 1, OFF: 0, REBOOT: 2, PDU_REBOOT: 2 },
    statusValues: { ON: 7, OFF: 8 },
  },
};

export function getVendorProfile(vendorProfile: string): VendorOidProfile {
  return (
    VENDOR_OID_PROFILES[vendorProfile as VendorOidProfileId] ??
    VENDOR_OID_PROFILES.apc
  );
}

/**
 * Infers the best-matching vendor OID profile from MIB-2 sysObjectID and sysDescr.
 */
export function detectProfileFromSysInfo(
  sysObjectId: string | null,
  sysDescr: string | null
): VendorOidProfileId | null {
  const oid = (sysObjectId ?? "").trim();
  const descr = (sysDescr ?? "").toLowerCase();

  if (
    descr.includes("apdu9953") ||
    oid.includes("1.3.6.1.4.1.318.1.3.4.5")
  ) {
    return "apc_rpdu2";
  }
  if (
    oid.startsWith("1.3.6.1.4.1.318.") ||
    descr.includes("ap7900") ||
    descr.includes("ap8932") ||
    descr.includes("ap8962") ||
    descr.includes("apc web/snmp")
  ) {
    return "apc";
  }
  if (oid.startsWith("1.3.6.1.4.1.850.") || descr.includes("tripp lite") || descr.includes("tripplite")) {
    return "tripplite_lx";
  }
  if (oid.startsWith("1.3.6.1.4.1.1718.4") || descr.includes("pro3x") || descr.includes("sentry4")) {
    return "servertech_sentry4";
  }
  if (oid.startsWith("1.3.6.1.4.1.1718.") || descr.includes("sentry") || descr.includes("server technology")) {
    return "servertech_sentry3";
  }
  if (oid.startsWith("1.3.6.1.4.1.19536.") || descr.includes("panduit")) {
    return "panduit";
  }
  if (oid.startsWith("1.3.6.1.4.1.30932.") || descr.includes("chatsworth") || descr.includes("econnect")) {
    return "chatsworth";
  }
  if (oid.startsWith("1.3.6.1.4.1.3808.") || descr.includes("cyberpower")) {
    return "cyberpower";
  }
  if (oid.startsWith("1.3.6.1.4.1.45740.") || descr.includes("digital loggers") || descr.includes("lpc9")) {
    return "dli";
  }
  if (oid.startsWith("1.3.6.1.4.1.51053.") || descr.includes("enconnex")) {
    return "enconnex";
  }
  if (oid.startsWith("1.3.6.1.4.1.21695.") || descr.includes("infrapower") || descr.includes("austin hughes")) {
    return "infrapower";
  }
  if (oid.startsWith("1.3.6.1.4.1.534.") || descr.includes("eaton")) {
    return "eaton";
  }
  if (oid.startsWith("1.3.6.1.4.1.13742.") || descr.includes("raritan")) {
    return "raritan";
  }

  return null;
}
