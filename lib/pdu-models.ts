import { detectProfileFromSysInfo, getVendorProfile, type VendorOidProfileId } from "./snmp-profiles";

export interface PduModelSpec {
  id: string;
  manufacturer: string;
  model: string;
  type: string;
  outletCount: number;
  vendorOidProfile: VendorOidProfileId;
}

export const PDU_MODEL_CATALOG: readonly PduModelSpec[] = [
  // APC
  {
    id: "AP7900B",
    manufacturer: "APC",
    model: "AP7900B",
    type: "1U Switched Rack PDU",
    outletCount: 8,
    vendorOidProfile: "apc",
  },
  {
    id: "AP8932",
    manufacturer: "APC",
    model: "AP8932",
    type: "0U Switched Rack PDU",
    outletCount: 24,
    vendorOidProfile: "apc",
  },
  {
    id: "AP8962",
    manufacturer: "APC",
    model: "AP8962",
    type: "0U Switched Rack PDU",
    outletCount: 24,
    vendorOidProfile: "apc",
  },
  {
    id: "APDU9953",
    manufacturer: "APC",
    model: "APDU9953",
    type: "0U Switched 9000 Series",
    outletCount: 24,
    vendorOidProfile: "apc_rpdu2",
  },

  // Chatsworth
  {
    id: "EA-5001-E",
    manufacturer: "Chatsworth",
    model: "EA-5001-E",
    type: "eConnect Switched PDU",
    outletCount: 24,
    vendorOidProfile: "chatsworth",
  },
  {
    id: "P5-1A1A5",
    manufacturer: "Chatsworth",
    model: "P5-1A1A5",
    type: "eConnect Switched PDU",
    outletCount: 24,
    vendorOidProfile: "chatsworth",
  },

  // CyberPower
  {
    id: "PDU 41003",
    manufacturer: "CyberPower",
    model: "PDU 41003",
    type: "1U Switched PDU",
    outletCount: 8,
    vendorOidProfile: "cyberpower",
  },

  // Digital Loggers
  {
    id: "DLI LPC9",
    manufacturer: "Digital Loggers",
    model: "DLI LPC9",
    type: "Web Power Switch Pro",
    outletCount: 8,
    vendorOidProfile: "dli",
  },

  // ENCONNEX
  {
    id: "ECX-SV1120040-N",
    manufacturer: "ENCONNEX",
    model: "ECX-SV1120040-N",
    type: "0U Switched PDU",
    outletCount: 24,
    vendorOidProfile: "enconnex",
  },

  // InfraPower
  {
    id: "PPS-02-S",
    manufacturer: "InfraPower",
    model: "PPS-02-S",
    type: "Switched Rack PDU",
    outletCount: 16,
    vendorOidProfile: "infrapower",
  },

  // Panduit
  {
    id: "G5/G6 Series",
    manufacturer: "Panduit",
    model: "G5/G6 Series",
    type: "G5/G6 Switched PDU",
    outletCount: 24,
    vendorOidProfile: "panduit",
  },

  // Server Technology
  {
    id: "C1S42CA-DFME2700",
    manufacturer: "Server Technology",
    model: "C1S42CA-DFME2700",
    type: "Sentry3 Switched PDU",
    outletCount: 42,
    vendorOidProfile: "servertech_sentry3",
  },
  {
    id: "C2WG36TE-DQME2M66",
    manufacturer: "Server Technology",
    model: "C2WG36TE-DQME2M66",
    type: "Sentry3 Switched PDU",
    outletCount: 36,
    vendorOidProfile: "servertech_sentry3",
  },
  {
    id: "PRO3X-C3WG36RL-DFJE2MT2",
    manufacturer: "Server Technology",
    model: "PRO3X-C3WG36RL-DFJE2MT2",
    type: "PRO3X Sentry4 Switched PDU",
    outletCount: 36,
    vendorOidProfile: "servertech_sentry4",
  },

  // Tripp Lite / Eaton
  {
    id: "PDU15NETLX",
    manufacturer: "Tripp Lite / Eaton",
    model: "PDU15NETLX",
    type: "1U Switched LX PDU",
    outletCount: 8,
    vendorOidProfile: "tripplite_lx",
  },
  {
    id: "PDUMH15NET2LX",
    manufacturer: "Tripp Lite / Eaton",
    model: "PDUMH15NET2LX",
    type: "1U Switched LX PDU",
    outletCount: 8,
    vendorOidProfile: "tripplite_lx",
  },
  {
    id: "PDUMVR30HVNETLX",
    manufacturer: "Tripp Lite / Eaton",
    model: "PDUMVR30HVNETLX",
    type: "0U Switched LX PDU",
    outletCount: 24,
    vendorOidProfile: "tripplite_lx",
  },
] as const;

export function findCatalogModel(
  modelName: string | null | undefined
): PduModelSpec | null {
  if (!modelName) return null;
  const normalized = modelName.trim().toLowerCase();
  if (!normalized) return null;
  return (
    PDU_MODEL_CATALOG.find(
      (item) =>
        item.id.toLowerCase() === normalized ||
        item.model.toLowerCase() === normalized
    ) ?? null
  );
}

export function getCatalogManufacturers(): Array<{
  manufacturer: string;
  models: PduModelSpec[];
}> {
  const map = new Map<string, PduModelSpec[]>();
  for (const spec of PDU_MODEL_CATALOG) {
    const list = map.get(spec.manufacturer) ?? [];
    list.push(spec);
    map.set(spec.manufacturer, list);
  }
  return Array.from(map.entries()).map(([manufacturer, models]) => ({
    manufacturer,
    models,
  }));
}

export function getModelDisplayInfo(
  modelName: string | null | undefined,
  vendorOidProfile: string
): { manufacturer: string; modelLabel: string; typeLabel: string } {
  const spec = findCatalogModel(modelName);
  if (spec) {
    return {
      manufacturer: spec.manufacturer,
      modelLabel: spec.model,
      typeLabel: spec.type,
    };
  }
  const profile = getVendorProfile(vendorOidProfile);
  return {
    manufacturer: profile.manufacturer,
    modelLabel: modelName?.trim() || profile.models[0] || vendorOidProfile.toUpperCase(),
    typeLabel: profile.displayName,
  };
}

export interface SnmpModelComparisonResult {
  matched: boolean;
  reason?: string;
  detectedModel?: string | null;
  detectedProfile?: VendorOidProfileId | null;
  detectedOutletCount?: number | null;
}

export function compareSnmpProbeToModel(
  selectedSpec: PduModelSpec,
  probe: {
    model: string | null;
    sysObjectId?: string | null;
    sysDescr: string | null;
    outletCount: number | null;
  }
): SnmpModelComparisonResult {
  const detectedProfile = detectProfileFromSysInfo(
    probe.sysObjectId ?? null,
    probe.sysDescr
  );
  const detectedModel = probe.model?.trim() || null;

  if (detectedProfile && detectedProfile !== selectedSpec.vendorOidProfile) {
    return {
      matched: false,
      reason: `Device reports OID profile '${detectedProfile}' (sysDescr/sysObjectID), which does not match '${selectedSpec.model}' (${selectedSpec.vendorOidProfile}).`,
      detectedModel,
      detectedProfile,
      detectedOutletCount: probe.outletCount,
    };
  }

  if (detectedModel) {
    const dNorm = detectedModel.toLowerCase();
    const sNorm = selectedSpec.model.toLowerCase();
    if (!dNorm.includes(sNorm) && !sNorm.includes(dNorm)) {
      return {
        matched: false,
        reason: `Device reported model '${detectedModel}', which does not match selected model '${selectedSpec.model}'.`,
        detectedModel,
        detectedProfile,
        detectedOutletCount: probe.outletCount,
      };
    }
  }

  if (
    probe.outletCount !== null &&
    probe.outletCount > 0 &&
    probe.outletCount !== selectedSpec.outletCount
  ) {
    return {
      matched: false,
      reason: `Device reported ${probe.outletCount} outlets, expected ${selectedSpec.outletCount} for ${selectedSpec.model}.`,
      detectedModel,
      detectedProfile,
      detectedOutletCount: probe.outletCount,
    };
  }

  return {
    matched: true,
    detectedModel: detectedModel ?? selectedSpec.model,
    detectedProfile: detectedProfile ?? selectedSpec.vendorOidProfile,
    detectedOutletCount: probe.outletCount ?? selectedSpec.outletCount,
  };
}

export const DEFAULT_OUTLET_MAC = "11:22:33:44:55:66";

export function formatDefaultOutletLabel(
  hostnameOrName: string,
  outletNumber: number
): string {
  return `${hostnameOrName.trim()}-${String(outletNumber).padStart(2, "0")}`;
}
