import { ROLE_RANK, type AccessRole, type UserGrantScope } from "./authz";

export interface BulkOutletResultItem {
  outletId: string;
  outletNumber: number;
  label: string;
  pduName?: string;
  ok: boolean;
  status?: string;
  warning?: string;
  error?: string;
}

export function evaluateOutletBulkAccess(
  scope: Pick<UserGrantScope, "isAdmin" | "pduWideRoleMap" | "outletRoleMap">,
  pduId: string,
  outletId: string
): { allowed: boolean; canView: boolean } {
  if (scope.isAdmin) {
    return { allowed: true, canView: true };
  }
  const pduRole = scope.pduWideRoleMap.get(pduId);
  const outletRole = scope.outletRoleMap.get(outletId);
  const bestRank = Math.max(
    pduRole ? ROLE_RANK[pduRole] : 0,
    outletRole ? ROLE_RANK[outletRole] : 0
  );
  return {
    canView: bestRank >= ROLE_RANK.viewer,
    allowed: bestRank >= ROLE_RANK.outlet_power,
  };
}

/**
 * Builds a denied bulk result while strictly redacting outlet number, label,
 * and parent PDU name when the caller does not have viewer access.
 */
export function buildBulkDeniedResult(
  outletId: string,
  canView: boolean,
  outlet?: { outletNumber: number; label: string },
  pduName?: string
): BulkOutletResultItem {
  if (!canView || !outlet) {
    return {
      outletId,
      outletNumber: 0,
      label: "Restricted Outlet",
      ok: false,
      error: "Forbidden: no access to this outlet",
    };
  }
  return {
    outletId,
    outletNumber: outlet.outletNumber,
    label: outlet.label,
    ...(pduName ? { pduName } : {}),
    ok: false,
    error: "Forbidden: requires 'outlet_power' permission on this outlet",
  };
}

export function summarizeBulkResults(results: BulkOutletResultItem[]): {
  succeededCount: number;
  cleanSuccessCount: number;
  warningCount: number;
  failedCount: number;
} {
  const succeededCount = results.filter((r) => r.ok).length;
  const warningCount = results.filter((r) => r.ok && Boolean(r.warning)).length;
  const cleanSuccessCount = succeededCount - warningCount;
  const failedCount = results.length - succeededCount;

  return {
    succeededCount,
    cleanSuccessCount,
    warningCount,
    failedCount,
  };
}
