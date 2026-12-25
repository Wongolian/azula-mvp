export type SemanticBadgeVariant = "emerald" | "neutral" | "amber" | "rose" | "indigo";

export interface OutletDistribution {
  isEmpty: boolean;
  total: number;
  onPct: number;
  offPct: number;
  unknownPct: number;
  onWidthPct: number;
  offWidthPct: number;
  unknownWidthPct: number;
  accessibleLabel: string;
}

/**
 * Computes mathematically consistent integer display percentages (summing to 100
 * via largest-remainder rounding) and exact unrounded bar widths for outlet counts.
 */
export function computeOutletDistribution(input: {
  totalOutlets: number;
  onCount: number;
  offCount: number;
  unknownCount: number;
}): OutletDistribution {
  const on = Math.max(0, Math.floor(input.onCount));
  const off = Math.max(0, Math.floor(input.offCount));
  const unknown = Math.max(0, Math.floor(input.unknownCount));
  const sum = on + off + unknown;
  const total = input.totalOutlets > 0 ? input.totalOutlets : sum;

  if (total <= 0 || sum <= 0) {
    return {
      isEmpty: true,
      total: 0,
      onPct: 0,
      offPct: 0,
      unknownPct: 0,
      onWidthPct: 0,
      offWidthPct: 0,
      unknownWidthPct: 0,
      accessibleLabel: "No accessible outlets in current inventory.",
    };
  }

  const onExact = (on / total) * 100;
  const offExact = (off / total) * 100;
  const unknownExact = (unknown / total) * 100;

  const floors = [
    { key: "on" as const, floor: Math.floor(onExact), rem: onExact - Math.floor(onExact) },
    { key: "off" as const, floor: Math.floor(offExact), rem: offExact - Math.floor(offExact) },
    {
      key: "unknown" as const,
      floor: Math.floor(unknownExact),
      rem: unknownExact - Math.floor(unknownExact),
    },
  ];

  let remainder = 100 - (floors[0].floor + floors[1].floor + floors[2].floor);
  const byRemainder = [...floors].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < byRemainder.length && remainder > 0; i++) {
    byRemainder[i].floor += 1;
    remainder -= 1;
  }

  const onPct = floors[0].floor;
  const offPct = floors[1].floor;
  const unknownPct = floors[2].floor;

  return {
    isEmpty: false,
    total,
    onPct,
    offPct,
    unknownPct,
    onWidthPct: onExact,
    offWidthPct: offExact,
    unknownWidthPct: unknownExact,
    accessibleLabel: `Outlet power distribution across ${total} outlets: ${on} on (${onPct}%), ${off} off (${offPct}%), ${unknown} unknown (${unknownPct}%).`,
  };
}

export interface StatusPresentation {
  variant: SemanticBadgeVariant;
  dotClass: string;
  glyph: string;
  label: string;
  srLabel: string;
}

/**
 * Shared semantic status presentation:
 * ON = emerald, OFF = neutral zinc, UNKNOWN = amber.
 */
export function getOutletStatusMeta(status: string): StatusPresentation {
  if (status === "ON") {
    return {
      variant: "emerald",
      dotClass: "bg-emerald-500",
      glyph: "●",
      label: "ON",
      srLabel: "Powered on",
    };
  }
  if (status === "OFF") {
    return {
      variant: "neutral",
      dotClass: "bg-zinc-400 dark:bg-zinc-500",
      glyph: "○",
      label: "OFF",
      srLabel: "Powered off",
    };
  }
  return {
    variant: "amber",
    dotClass: "bg-amber-500",
    glyph: "?",
    label: "UNKNOWN",
    srLabel: "Status unknown",
  };
}

export function getPduOnlineMeta(isOnline: boolean): StatusPresentation {
  if (isOnline) {
    return {
      variant: "emerald",
      dotClass: "bg-emerald-500",
      glyph: "●",
      label: "Online",
      srLabel: "Online",
    };
  }
  return {
    variant: "rose",
    dotClass: "bg-rose-500",
    glyph: "!",
    label: "Offline",
    srLabel: "Offline",
  };
}

export function getAuditOutcomeMeta(
  success: boolean,
  details?: Record<string, unknown> | null
): { variant: SemanticBadgeVariant; label: string } {
  if (!success) {
    return { variant: "rose", label: "Failed" };
  }
  if (details && typeof details.warning === "string" && details.warning.trim().length > 0) {
    return { variant: "amber", label: "Warning" };
  }
  return { variant: "emerald", label: "Success" };
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  OUTLET_ON: "Outlet Power On",
  OUTLET_OFF: "Outlet Power Off",
  OUTLET_REBOOT: "Outlet Reboot",
  OUTLET_METADATA_UPDATE: "Outlet Metadata Updated",
  PDU_REBOOT: "Full PDU Reboot",
  PDU_POLL: "PDU Status Poll",
  ADMIN_PDU_CREATE: "PDU Added",
  ADMIN_PDU_UPDATE: "PDU Updated",
  ADMIN_PDU_DELETE: "PDU Deleted",
  ADMIN_TEAM_CREATE: "Team Created",
  ADMIN_TEAM_UPDATE: "Team Updated",
  ADMIN_TEAM_DELETE: "Team Deleted",
  ADMIN_GRANT_CREATE: "Access Grant Added",
  ADMIN_GRANT_DELETE: "Access Grant Removed",
  ADMIN_SNMP_TEST: "SNMP Connectivity Test",
  ADMIN_SNMP_DISCOVER: "SNMP Discovery Walk",
  ADMIN_CSV_EXPORT: "CSV Export Downloaded",
};

export const SYSTEM_AUDIT_ACTION_GROUPS: ReadonlyArray<{
  label: string;
  actions: ReadonlyArray<{ value: string; label: string }>;
}> = [
  {
    label: "Power Operations",
    actions: [
      { value: "OUTLET_ON", label: AUDIT_ACTION_LABELS.OUTLET_ON },
      { value: "OUTLET_OFF", label: AUDIT_ACTION_LABELS.OUTLET_OFF },
      { value: "OUTLET_REBOOT", label: AUDIT_ACTION_LABELS.OUTLET_REBOOT },
      { value: "PDU_REBOOT", label: AUDIT_ACTION_LABELS.PDU_REBOOT },
      { value: "PDU_POLL", label: AUDIT_ACTION_LABELS.PDU_POLL },
    ],
  },
  {
    label: "Inventory & Metadata",
    actions: [
      {
        value: "OUTLET_METADATA_UPDATE",
        label: AUDIT_ACTION_LABELS.OUTLET_METADATA_UPDATE,
      },
      { value: "ADMIN_PDU_CREATE", label: AUDIT_ACTION_LABELS.ADMIN_PDU_CREATE },
      { value: "ADMIN_PDU_UPDATE", label: AUDIT_ACTION_LABELS.ADMIN_PDU_UPDATE },
      { value: "ADMIN_PDU_DELETE", label: AUDIT_ACTION_LABELS.ADMIN_PDU_DELETE },
    ],
  },
  {
    label: "Teams & Access Grants",
    actions: [
      { value: "ADMIN_TEAM_CREATE", label: AUDIT_ACTION_LABELS.ADMIN_TEAM_CREATE },
      { value: "ADMIN_TEAM_UPDATE", label: AUDIT_ACTION_LABELS.ADMIN_TEAM_UPDATE },
      { value: "ADMIN_TEAM_DELETE", label: AUDIT_ACTION_LABELS.ADMIN_TEAM_DELETE },
      {
        value: "ADMIN_GRANT_CREATE",
        label: AUDIT_ACTION_LABELS.ADMIN_GRANT_CREATE,
      },
      {
        value: "ADMIN_GRANT_DELETE",
        label: AUDIT_ACTION_LABELS.ADMIN_GRANT_DELETE,
      },
    ],
  },
  {
    label: "Diagnostics & Exports",
    actions: [
      { value: "ADMIN_SNMP_TEST", label: AUDIT_ACTION_LABELS.ADMIN_SNMP_TEST },
      {
        value: "ADMIN_SNMP_DISCOVER",
        label: AUDIT_ACTION_LABELS.ADMIN_SNMP_DISCOVER,
      },
      { value: "ADMIN_CSV_EXPORT", label: AUDIT_ACTION_LABELS.ADMIN_CSV_EXPORT },
    ],
  },
];

export const SYSTEM_AUDIT_ACTIONS: ReadonlyArray<string> = Object.keys(
  AUDIT_ACTION_LABELS
);

export function isSystemAuditAction(action: string): boolean {
  return Object.prototype.hasOwnProperty.call(AUDIT_ACTION_LABELS, action);
}

export function formatAuditActionLabel(action: string): string {
  if (AUDIT_ACTION_LABELS[action]) {
    return AUDIT_ACTION_LABELS[action];
  }
  return action
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

const INTERACTIVE_SELECTOR =
  'input, button, a, select, textarea, summary, [role="button"], [role="checkbox"], [role="menuitem"], [role="switch"]';

/**
 * Returns true if the event target resides inside a nested interactive element
 * strictly beneath currentTarget, preventing row keyboard handlers from
 * intercepting native checkbox Space or button/link activation.
 */
export function isNestedInteractiveEvent(
  target: EventTarget | null,
  currentTarget: EventTarget | null
): boolean {
  if (
    !target ||
    !currentTarget ||
    typeof (target as Element).closest !== "function"
  ) {
    return false;
  }
  const el = target as Element;
  const interactive = el.closest(INTERACTIVE_SELECTOR);
  return Boolean(interactive && interactive !== currentTarget);
}

/**
 * Computes the 1-based page number containing outletId within filteredOutlets,
 * or null if the outlet is currently excluded by active filters.
 */
export function findOutletPageIndex(
  filteredOutlets: ReadonlyArray<{ id: string }>,
  outletId: string,
  pageSize: number
): number | null {
  if (pageSize <= 0) return null;
  const idx = filteredOutlets.findIndex((o) => o.id === outletId);
  if (idx === -1) return null;
  return Math.floor(idx / pageSize) + 1;
}
