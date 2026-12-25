import type { AccessibleOutletRow } from "@/lib/authz";

export type SortKey =
  | "label"
  | "pdu"
  | "mac"
  | "outlet"
  | "location"
  | "status"
  | "device";
export type SortDir = "asc" | "desc";
export type DashboardView = "outlets" | "pdus";
export type StatusFilter = "ALL" | "ON" | "OFF" | "UNKNOWN";

export const MAX_BULK_SELECTION = 50;

export const ROLE_BADGE: Record<string, "indigo" | "emerald" | "neutral"> = {
  pdu_power: "indigo",
  outlet_power: "emerald",
  viewer: "neutral",
};

export interface BulkSelectedOutletMeta {
  id: string;
  pduId: string;
  pduName: string;
  outletNumber: number;
  label: string;
  connectedDeviceName: string;
  status: string;
}

export function toBulkMeta(o: AccessibleOutletRow): BulkSelectedOutletMeta {
  return {
    id: o.id,
    pduId: o.pduId,
    pduName: o.pduName,
    outletNumber: o.outletNumber,
    label: o.label,
    connectedDeviceName: o.connectedDeviceName,
    status: o.status,
  };
}

export interface BulkResultItem {
  outletId: string;
  outletNumber: number;
  label: string;
  pduName?: string;
  ok: boolean;
  status?: string;
  warning?: string;
  error?: string;
}

export interface BulkExecutionSummary {
  action: "ON" | "OFF" | "REBOOT";
  results: BulkResultItem[];
  succeededCount: number;
  cleanSuccessCount: number;
  warningCount: number;
  failedCount: number;
}

/**
 * Synchronizes cross-page bulk selection metadata against the latest known
 * outlet rows (or partial single-outlet patches) while preserving unrelated
 * and off-page selections. Returns the original Map reference when unchanged.
 */
export function syncBulkSelectionMap<
  T extends {
    id: string;
    label: string;
    connectedDeviceName: string;
    status: string;
  },
>(
  prev: Map<string, T>,
  latestRows: ReadonlyArray<{
    id: string;
    label?: string;
    connectedDeviceName?: string;
    status?: string;
  }>
): Map<string, T> {
  if (prev.size === 0 || latestRows.length === 0) return prev;

  let changed = false;
  let next: Map<string, T> | null = null;

  for (const row of latestRows) {
    const existing = prev.get(row.id);
    if (!existing) continue;
    const nextLabel = row.label !== undefined ? row.label : existing.label;
    const nextDevice =
      row.connectedDeviceName !== undefined
        ? row.connectedDeviceName
        : existing.connectedDeviceName;
    const nextStatus = row.status !== undefined ? row.status : existing.status;

    if (
      existing.label !== nextLabel ||
      existing.connectedDeviceName !== nextDevice ||
      existing.status !== nextStatus
    ) {
      if (!next) next = new Map(prev);
      next.set(row.id, {
        ...existing,
        label: nextLabel,
        connectedDeviceName: nextDevice,
        status: nextStatus,
      });
      changed = true;
    }
  }

  return changed && next ? next : prev;
}

/**
 * Applies a partial update to an inspected outlet record only if the current
 * selection inside the functional updater still matches targetId.
 */
export function applyOutletUpdateIfSelected<T extends { id: string }>(
  prev: T | null,
  targetId: string,
  patch: Partial<T>
): T | null {
  if (!prev || prev.id !== targetId) return prev;
  return { ...prev, ...patch };
}
