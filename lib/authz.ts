import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { NextResponse } from "next/server";
import { accessGrants, db, outlets, pdus, type Outlet, type Pdu } from "@/db";
import { escapeLikePattern } from "./security";
import type { SessionUser } from "./session";
import { extractMacSearchHex } from "./validation";

export type PublicPdu = Omit<Pdu, "credentialId">;

export function toPublicPdu(pdu: Pdu): PublicPdu {
  const { credentialId: _credentialId, ...publicFields } = pdu;
  return publicFields;
}

export type AccessRole = "viewer" | "outlet_power" | "pdu_power";

export const ROLE_RANK: Record<AccessRole, number> = {
  viewer: 1,
  outlet_power: 2,
  pdu_power: 3,
};

export class AuthzError extends Error {
  status: number;

  constructor(message: string, status = 403) {
    super(message);
    this.name = "AuthzError";
    this.status = status;
  }
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof AuthzError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error("[API Error]", err);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

export function requireSession(session: SessionUser | null): SessionUser {
  if (!session) {
    throw new AuthzError("Authentication required", 401);
  }
  return session;
}

export function requireAdmin(session: SessionUser | null): SessionUser {
  const authed = requireSession(session);
  if (!authed.isAdmin) {
    throw new AuthzError("Administrator privileges required", 403);
  }
  return authed;
}

function principalCondition(session: SessionUser) {
  const userCond = and(
    eq(accessGrants.principalType, "user"),
    eq(accessGrants.userSub, session.userId)
  );
  if (session.teamIds.length === 0) {
    return userCond;
  }
  const teamCond = and(
    eq(accessGrants.principalType, "team"),
    inArray(accessGrants.teamId, session.teamIds)
  );
  return or(userCond, teamCond);
}

function highestRole(roles: AccessRole[]): AccessRole | null {
  if (roles.length === 0) return null;
  let best = roles[0];
  for (const r of roles) {
    if (ROLE_RANK[r] > ROLE_RANK[best]) {
      best = r;
    }
  }
  return best;
}

export async function requirePduPermission(
  session: SessionUser | null,
  pduId: string,
  requiredRole: AccessRole
): Promise<{ session: SessionUser; pdu: Pdu; effectiveRole: AccessRole }> {
  const authed = requireSession(session);

  const [pdu] = await db.select().from(pdus).where(eq(pdus.id, pduId)).limit(1);
  if (!pdu) {
    throw new AuthzError("PDU not found", 404);
  }

  if (authed.isAdmin) {
    return { session: authed, pdu, effectiveRole: "pdu_power" };
  }

  const grants = await db
    .select({ role: accessGrants.role, outletId: accessGrants.outletId })
    .from(accessGrants)
    .where(and(eq(accessGrants.pduId, pduId), principalCondition(authed)));

  if (grants.length === 0) {
    throw new AuthzError("Forbidden: no access to this PDU", 403);
  }

  // PDU-level grants (outletId IS NULL) govern PDU-wide actions (like PDU_REBOOT).
  // Outlet-level grants allow viewing the PDU (viewer) in addition to those specific outlets.
  const pduWideRoles = grants
    .filter((g) => g.outletId === null)
    .map((g) => g.role as AccessRole);

  const effectivePduRole = highestRole(pduWideRoles) ?? "viewer";

  if (ROLE_RANK[effectivePduRole] < ROLE_RANK[requiredRole]) {
    throw new AuthzError(
      `Forbidden: requires '${requiredRole}' permission on this PDU`,
      403
    );
  }

  return { session: authed, pdu, effectiveRole: effectivePduRole };
}

export async function requireOutletPermission(
  session: SessionUser | null,
  outletId: string,
  requiredRole: AccessRole
): Promise<{
  session: SessionUser;
  outlet: Outlet;
  pdu: Pdu;
  effectiveRole: AccessRole;
}> {
  const authed = requireSession(session);

  const [outlet] = await db.select().from(outlets).where(eq(outlets.id, outletId)).limit(1);
  if (!outlet) {
    throw new AuthzError("Outlet not found", 404);
  }

  const [pdu] = await db.select().from(pdus).where(eq(pdus.id, outlet.pduId)).limit(1);
  if (!pdu) {
    throw new AuthzError("Parent PDU not found", 404);
  }

  if (authed.isAdmin) {
    return { session: authed, outlet, pdu, effectiveRole: "pdu_power" };
  }

  const grants = await db
    .select({ role: accessGrants.role })
    .from(accessGrants)
    .where(
      and(
        eq(accessGrants.pduId, outlet.pduId),
        or(isNull(accessGrants.outletId), eq(accessGrants.outletId, outlet.id)),
        principalCondition(authed)
      )
    );

  const effectiveRole = highestRole(grants.map((g) => g.role as AccessRole));

  if (!effectiveRole || ROLE_RANK[effectiveRole] < ROLE_RANK[requiredRole]) {
    throw new AuthzError(
      `Forbidden: requires '${requiredRole}' permission on this outlet`,
      403
    );
  }

  return { session: authed, outlet, pdu, effectiveRole };
}

export interface AccessiblePduSummary extends PublicPdu {
  effectiveRole: AccessRole;
  matchedOutletsCount: number;
}

export interface UserGrantScope {
  isAdmin: boolean;
  hasAnyGrant: boolean;
  pduWideRoleMap: Map<string, AccessRole>;
  outletRoleMap: Map<string, AccessRole>;
  outletIdsByPduMap: Map<string, Set<string>>;
  wholePduIds: string[];
  specificOutletIds: string[];
  accessiblePduIds: string[];
  outletRbacWhere: SQL | undefined;
  pduRbacWhere: SQL | undefined;
}

export async function resolveUserGrantScope(
  session: SessionUser
): Promise<UserGrantScope> {
  const pduWideRoleMap = new Map<string, AccessRole>();
  const outletRoleMap = new Map<string, AccessRole>();
  const outletIdsByPduMap = new Map<string, Set<string>>();

  if (session.isAdmin) {
    return {
      isAdmin: true,
      hasAnyGrant: true,
      pduWideRoleMap,
      outletRoleMap,
      outletIdsByPduMap,
      wholePduIds: [],
      specificOutletIds: [],
      accessiblePduIds: [],
      outletRbacWhere: undefined,
      pduRbacWhere: undefined,
    };
  }

  const grants = await db
    .select({
      pduId: accessGrants.pduId,
      outletId: accessGrants.outletId,
      role: accessGrants.role,
    })
    .from(accessGrants)
    .where(principalCondition(session));

  if (grants.length === 0) {
    return {
      isAdmin: false,
      hasAnyGrant: false,
      pduWideRoleMap,
      outletRoleMap,
      outletIdsByPduMap,
      wholePduIds: [],
      specificOutletIds: [],
      accessiblePduIds: [],
      outletRbacWhere: undefined,
      pduRbacWhere: undefined,
    };
  }

  const wholePduSet = new Set<string>();
  const specificOutletSet = new Set<string>();
  const accessiblePduSet = new Set<string>();

  for (const g of grants) {
    const role = g.role as AccessRole;
    accessiblePduSet.add(g.pduId);
    if (g.outletId === null) {
      wholePduSet.add(g.pduId);
      const existing = pduWideRoleMap.get(g.pduId);
      if (!existing || ROLE_RANK[role] > ROLE_RANK[existing]) {
        pduWideRoleMap.set(g.pduId, role);
      }
    } else {
      specificOutletSet.add(g.outletId);
      const existing = outletRoleMap.get(g.outletId);
      if (!existing || ROLE_RANK[role] > ROLE_RANK[existing]) {
        outletRoleMap.set(g.outletId, role);
      }
      let set = outletIdsByPduMap.get(g.pduId);
      if (!set) {
        set = new Set<string>();
        outletIdsByPduMap.set(g.pduId, set);
      }
      set.add(g.outletId);
    }
  }

  const wholePduIds = Array.from(wholePduSet);
  const specificOutletIds = Array.from(specificOutletSet);
  const accessiblePduIds = Array.from(accessiblePduSet);

  let outletRbacWhere: SQL | undefined;
  if (wholePduIds.length > 0 && specificOutletIds.length > 0) {
    outletRbacWhere = or(
      inArray(outlets.pduId, wholePduIds),
      inArray(outlets.id, specificOutletIds)
    );
  } else if (wholePduIds.length > 0) {
    outletRbacWhere = inArray(outlets.pduId, wholePduIds);
  } else if (specificOutletIds.length > 0) {
    outletRbacWhere = inArray(outlets.id, specificOutletIds);
  }

  const pduRbacWhere =
    accessiblePduIds.length > 0 ? inArray(pdus.id, accessiblePduIds) : undefined;

  return {
    isAdmin: false,
    hasAnyGrant: true,
    pduWideRoleMap,
    outletRoleMap,
    outletIdsByPduMap,
    wholePduIds,
    specificOutletIds,
    accessiblePduIds,
    outletRbacWhere,
    pduRbacWhere,
  };
}

export async function getAccessiblePdus(
  session: SessionUser,
  searchQuery?: string
): Promise<AccessiblePduSummary[]> {
  const scope = await resolveUserGrantScope(session);
  if (!scope.hasAnyGrant) return [];

  const q = searchQuery?.trim() ?? "";
  const filterConds: SQL[] = [];
  if (scope.pduRbacWhere) {
    filterConds.push(scope.pduRbacWhere);
  }

  if (q.length > 0) {
    const pattern = `%${escapeLikePattern(q)}%`;
    const macHex = extractMacSearchHex(q);
    const macPattern = macHex ? `%${macHex}%` : null;

    const outletTextCond = macPattern
      ? or(
          sql`${outlets.connectedMac}::text ILIKE ${pattern}`,
          sql`replace(${outlets.connectedMac}::text, ':', '') ILIKE ${macPattern}`,
          ilike(outlets.connectedDeviceName, pattern),
          ilike(outlets.label, pattern)
        )
      : or(
          sql`${outlets.connectedMac}::text ILIKE ${pattern}`,
          ilike(outlets.connectedDeviceName, pattern),
          ilike(outlets.label, pattern)
        );

    // Authorization-aware outlet search: only match outlets the user can actually view
    const outletSearchWhere = scope.outletRbacWhere
      ? and(scope.outletRbacWhere, outletTextCond)
      : outletTextCond;

    const matchingMacRows = await db
      .select({ pduId: outlets.pduId })
      .from(outlets)
      .where(outletSearchWhere);
    const macPduIds = [...new Set(matchingMacRows.map((r) => r.pduId))];

    const pduTextConds: SQL[] = [
      ilike(pdus.name, pattern),
      ilike(pdus.location, pattern),
      ilike(pdus.fqdn, pattern),
      sql`array_to_string(${pdus.tags}, ' ') ILIKE ${pattern}`,
      ...(macPattern
        ? [sql`replace(${pdus.macAddress}::text, ':', '') ILIKE ${macPattern}`]
        : []),
      ...(macPduIds.length > 0 ? [inArray(pdus.id, macPduIds)] : []),
    ];

    filterConds.push(or(...pduTextConds)!);
  }

  const matchedPdus = await db
    .select()
    .from(pdus)
    .where(filterConds.length > 0 ? and(...filterConds) : undefined)
    .orderBy(asc(pdus.name), asc(pdus.id));

  if (session.isAdmin) {
    return matchedPdus.map((p) => ({
      ...toPublicPdu(p),
      effectiveRole: "pdu_power",
      matchedOutletsCount: p.outletCount,
    }));
  }

  return matchedPdus.map((pdu) => {
    const pduWideRole = scope.pduWideRoleMap.get(pdu.id);
    const outletSpecificCount = scope.outletIdsByPduMap.get(pdu.id)?.size ?? 0;
    const effectiveRole: AccessRole = pduWideRole ?? "viewer";

    return {
      ...toPublicPdu(pdu),
      effectiveRole,
      matchedOutletsCount: pduWideRole ? pdu.outletCount : outletSpecificCount,
    };
  });
}

export interface OutletWithRole extends Outlet {
  effectiveRole: AccessRole;
}

export async function getPduWithAccessibleOutlets(
  session: SessionUser,
  pduId: string
): Promise<{
  pdu: PublicPdu;
  effectivePduRole: AccessRole;
  outlets: OutletWithRole[];
}> {
  const { pdu, effectiveRole } = await requirePduPermission(session, pduId, "viewer");

  const pduOutlets = await db
    .select()
    .from(outlets)
    .where(eq(outlets.pduId, pduId))
    .orderBy(asc(outlets.outletNumber));

  if (session.isAdmin) {
    return {
      pdu: toPublicPdu(pdu),
      effectivePduRole: "pdu_power",
      outlets: pduOutlets.map((o) => ({ ...o, effectiveRole: "pdu_power" })),
    };
  }

  const grants = await db
    .select({
      outletId: accessGrants.outletId,
      role: accessGrants.role,
    })
    .from(accessGrants)
    .where(and(eq(accessGrants.pduId, pduId), principalCondition(session)));

  let pduWideBest: AccessRole | null = null;
  const outletRoleMap = new Map<string, AccessRole>();

  for (const g of grants) {
    const role = g.role as AccessRole;
    if (g.outletId === null) {
      if (!pduWideBest || ROLE_RANK[role] > ROLE_RANK[pduWideBest]) {
        pduWideBest = role;
      }
    } else {
      const existing = outletRoleMap.get(g.outletId);
      if (!existing || ROLE_RANK[role] > ROLE_RANK[existing]) {
        outletRoleMap.set(g.outletId, role);
      }
    }
  }

  const visibleOutlets: OutletWithRole[] = [];
  for (const outlet of pduOutlets) {
    const outletBest = outletRoleMap.get(outlet.id);
    const combined =
      pduWideBest && outletBest
        ? ROLE_RANK[pduWideBest] >= ROLE_RANK[outletBest]
          ? pduWideBest
          : outletBest
        : pduWideBest ?? outletBest ?? null;
    if (combined) {
      visibleOutlets.push({ ...outlet, effectiveRole: combined });
    }
  }

  return {
    pdu: toPublicPdu(pdu),
    effectivePduRole: effectiveRole,
    outlets: visibleOutlets,
  };
}

export interface AccessibleOutletRow {
  id: string;
  pduId: string;
  outletNumber: number;
  label: string;
  connectedMac: string | null;
  connectedDeviceName: string;
  status: string;
  statusUpdatedAt: Date | null;
  pduName: string;
  pduFqdn: string | null;
  pduIp: string | null;
  pduLocation: string;
  pduModel: string | null;
  pduVendorOidProfile: string;
  pduTags: string[];
  pduIsOnline: boolean;
  effectiveRole: AccessRole;
}

export interface PaginatedOutletsResult {
  items: AccessibleOutletRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  stats: {
    totalOutlets: number;
    onCount: number;
    offCount: number;
    unknownCount: number;
    totalPdus: number;
    onlinePdus: number;
  };
  availableTags: string[];
}

export type OutletSortKey =
  | "label"
  | "pdu"
  | "mac"
  | "outlet"
  | "location"
  | "status"
  | "device";

export interface OutletQueryOptions {
  q?: string;
  status?: "ON" | "OFF" | "UNKNOWN";
  tag?: string;
  pduId?: string;
  sortKey?: OutletSortKey;
  sortDir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export async function getAccessibleOutletsPaginated(
  session: SessionUser,
  options: OutletQueryOptions = {}
): Promise<PaginatedOutletsResult> {
  const pageSize = Math.min(Math.max(options.pageSize ?? 25, 10), 100);
  const requestedPage = Math.max(options.page ?? 1, 1);

  const emptyResult: PaginatedOutletsResult = {
    items: [],
    total: 0,
    page: 1,
    pageSize,
    totalPages: 1,
    stats: {
      totalOutlets: 0,
      onCount: 0,
      offCount: 0,
      unknownCount: 0,
      totalPdus: 0,
      onlinePdus: 0,
    },
    availableTags: [],
  };

  const scope = await resolveUserGrantScope(session);
  if (!scope.hasAnyGrant) {
    return emptyResult;
  }

  const { pduWideRoleMap, outletRoleMap, outletRbacWhere: rbacWhere } = scope;

  const filterConds: SQL[] = [];
  if (rbacWhere) filterConds.push(rbacWhere);

  const q = options.q?.trim();
  if (q) {
    const pattern = `%${escapeLikePattern(q)}%`;
    const macHex = extractMacSearchHex(q);
    const macPattern = macHex ? `%${macHex}%` : null;

    filterConds.push(
      or(
        ilike(outlets.label, pattern),
        ilike(outlets.connectedDeviceName, pattern),
        sql`${outlets.connectedMac}::text ILIKE ${pattern}`,
        ...(macPattern
          ? [
              sql`replace(${outlets.connectedMac}::text, ':', '') ILIKE ${macPattern}`,
              sql`replace(${pdus.macAddress}::text, ':', '') ILIKE ${macPattern}`,
            ]
          : []),
        ilike(pdus.name, pattern),
        ilike(pdus.fqdn, pattern),
        sql`${pdus.ip}::text ILIKE ${pattern}`,
        ilike(pdus.location, pattern),
        ilike(pdus.model, pattern),
        sql`array_to_string(${pdus.tags}, ' ') ILIKE ${pattern}`
      )!
    );
  }

  if (options.status) {
    filterConds.push(eq(outlets.status, options.status));
  }

  if (options.tag?.trim()) {
    filterConds.push(sql`${options.tag.trim()} = ANY(${pdus.tags})`);
  }

  if (options.pduId) {
    filterConds.push(eq(outlets.pduId, options.pduId));
  }

  const whereClause = filterConds.length > 0 ? and(...filterConds) : undefined;

  const [countRows, statsRows, tagRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(outlets)
      .innerJoin(pdus, eq(outlets.pduId, pdus.id))
      .where(whereClause),
    db
      .select({
        totalOutlets: sql<number>`count(*)::int`,
        onCount: sql<number>`count(*) FILTER (WHERE ${outlets.status} = 'ON')::int`,
        offCount: sql<number>`count(*) FILTER (WHERE ${outlets.status} = 'OFF')::int`,
        unknownCount: sql<number>`count(*) FILTER (WHERE ${outlets.status} = 'UNKNOWN')::int`,
        totalPdus: sql<number>`count(DISTINCT ${pdus.id})::int`,
        onlinePdus: sql<number>`count(DISTINCT ${pdus.id}) FILTER (WHERE ${pdus.isOnline} = true)::int`,
      })
      .from(outlets)
      .innerJoin(pdus, eq(outlets.pduId, pdus.id))
      .where(rbacWhere),
    db
      .select({ tag: sql<string>`DISTINCT unnest(${pdus.tags})` })
      .from(outlets)
      .innerJoin(pdus, eq(outlets.pduId, pdus.id))
      .where(rbacWhere),
  ]);

  const total = countRows[0]?.count ?? 0;
  const totalPages = Math.max(Math.ceil(total / pageSize), 1);
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * pageSize;

  const dirFn = options.sortDir === "desc" ? desc : asc;
  const orderByCols =
    options.sortKey === "label"
      ? [dirFn(outlets.label), asc(pdus.name), asc(outlets.outletNumber), asc(outlets.id)]
      : options.sortKey === "mac"
        ? [dirFn(outlets.connectedMac), asc(pdus.name), asc(outlets.outletNumber), asc(outlets.id)]
        : options.sortKey === "outlet"
          ? [dirFn(outlets.outletNumber), asc(pdus.name), asc(outlets.id)]
          : options.sortKey === "location"
            ? [dirFn(pdus.location), asc(pdus.name), asc(outlets.outletNumber), asc(outlets.id)]
            : options.sortKey === "device"
              ? [dirFn(outlets.connectedDeviceName), asc(pdus.name), asc(outlets.outletNumber), asc(outlets.id)]
              : options.sortKey === "status"
                ? [dirFn(outlets.status), asc(pdus.name), asc(outlets.outletNumber), asc(outlets.id)]
                : [dirFn(pdus.name), asc(outlets.outletNumber), asc(outlets.id)];

  const rows = await db
    .select({
      id: outlets.id,
      pduId: outlets.pduId,
      outletNumber: outlets.outletNumber,
      label: outlets.label,
      connectedMac: outlets.connectedMac,
      connectedDeviceName: outlets.connectedDeviceName,
      status: outlets.status,
      statusUpdatedAt: outlets.statusUpdatedAt,
      pduName: pdus.name,
      pduFqdn: pdus.fqdn,
      pduIp: pdus.ip,
      pduLocation: pdus.location,
      pduModel: pdus.model,
      pduVendorOidProfile: pdus.vendorOidProfile,
      pduTags: pdus.tags,
      pduIsOnline: pdus.isOnline,
    })
    .from(outlets)
    .innerJoin(pdus, eq(outlets.pduId, pdus.id))
    .where(whereClause)
    .orderBy(...orderByCols)
    .limit(pageSize)
    .offset(offset);

  const items: AccessibleOutletRow[] = rows.map((row) => {
    let effectiveRole: AccessRole = "viewer";
    if (session.isAdmin) {
      effectiveRole = "pdu_power";
    } else {
      const candidates = [
        pduWideRoleMap.get(row.pduId),
        outletRoleMap.get(row.id),
      ].filter((r): r is AccessRole => Boolean(r));
      effectiveRole = highestRole(candidates) ?? "viewer";
    }
    return {
      ...row,
      effectiveRole,
    };
  });

  const s = statsRows[0];
  return {
    items,
    total,
    page,
    pageSize,
    totalPages,
    stats: {
      totalOutlets: s?.totalOutlets ?? 0,
      onCount: s?.onCount ?? 0,
      offCount: s?.offCount ?? 0,
      unknownCount: s?.unknownCount ?? 0,
      totalPdus: s?.totalPdus ?? 0,
      onlinePdus: s?.onlinePdus ?? 0,
    },
    availableTags: tagRows
      .map((r) => r.tag)
      .filter((t): t is string => Boolean(t))
      .sort(),
  };
}

export interface PaginatedPdusResult {
  items: AccessiblePduSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function getAccessiblePdusPaginated(
  session: SessionUser,
  options: { q?: string; tag?: string; page?: number; pageSize?: number } = {}
): Promise<PaginatedPdusResult> {
  const pageSize = Math.min(Math.max(options.pageSize ?? 25, 10), 100);
  const requestedPage = Math.max(options.page ?? 1, 1);

  const scope = await resolveUserGrantScope(session);
  if (!scope.hasAnyGrant) {
    return {
      items: [],
      total: 0,
      page: 1,
      pageSize,
      totalPages: 1,
    };
  }

  const filterConds: SQL[] = [];
  if (scope.pduRbacWhere) {
    filterConds.push(scope.pduRbacWhere);
  }

  const tag = options.tag?.trim();
  if (tag) {
    filterConds.push(sql`${tag} = ANY(${pdus.tags})`);
  }

  const q = options.q?.trim();
  if (q) {
    const pattern = `%${escapeLikePattern(q)}%`;
    const macHex = extractMacSearchHex(q);
    const macPattern = macHex ? `%${macHex}%` : null;

    const outletTextCond = macPattern
      ? or(
          sql`${outlets.connectedMac}::text ILIKE ${pattern}`,
          sql`replace(${outlets.connectedMac}::text, ':', '') ILIKE ${macPattern}`,
          ilike(outlets.connectedDeviceName, pattern),
          ilike(outlets.label, pattern)
        )
      : or(
          sql`${outlets.connectedMac}::text ILIKE ${pattern}`,
          ilike(outlets.connectedDeviceName, pattern),
          ilike(outlets.label, pattern)
        );

    const outletSearchWhere = scope.outletRbacWhere
      ? and(scope.outletRbacWhere, outletTextCond)
      : outletTextCond;

    const matchingMacRows = await db
      .select({ pduId: outlets.pduId })
      .from(outlets)
      .where(outletSearchWhere);
    const macPduIds = [...new Set(matchingMacRows.map((r) => r.pduId))];

    const pduTextConds: SQL[] = [
      ilike(pdus.name, pattern),
      ilike(pdus.location, pattern),
      ilike(pdus.fqdn, pattern),
      sql`array_to_string(${pdus.tags}, ' ') ILIKE ${pattern}`,
      ...(macPattern
        ? [sql`replace(${pdus.macAddress}::text, ':', '') ILIKE ${macPattern}`]
        : []),
      ...(macPduIds.length > 0 ? [inArray(pdus.id, macPduIds)] : []),
    ];

    filterConds.push(or(...pduTextConds)!);
  }

  const whereClause = filterConds.length > 0 ? and(...filterConds) : undefined;

  const [countRows] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(pdus)
    .where(whereClause);

  const total = countRows?.count ?? 0;
  const totalPages = Math.max(Math.ceil(total / pageSize), 1);
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * pageSize;

  const rows = await db
    .select()
    .from(pdus)
    .where(whereClause)
    .orderBy(asc(pdus.name), asc(pdus.id))
    .limit(pageSize)
    .offset(offset);

  const items: AccessiblePduSummary[] = rows.map((pdu) => {
    if (session.isAdmin) {
      return {
        ...toPublicPdu(pdu),
        effectiveRole: "pdu_power",
        matchedOutletsCount: pdu.outletCount,
      };
    }
    const pduWideRole = scope.pduWideRoleMap.get(pdu.id);
    const outletSpecificCount = scope.outletIdsByPduMap.get(pdu.id)?.size ?? 0;
    return {
      ...toPublicPdu(pdu),
      effectiveRole: pduWideRole ?? "viewer",
      matchedOutletsCount: pduWideRole ? pdu.outletCount : outletSpecificCount,
    };
  });

  return {
    items,
    total,
    page,
    pageSize,
    totalPages,
  };
}

export async function getAllAccessibleOutlets(session: SessionUser): Promise<{
  items: AccessibleOutletRow[];
  availableTags: string[];
}> {
  let pduWideRoleMap = new Map<string, AccessRole>();
  let outletRoleMap = new Map<string, AccessRole>();
  let rbacWhere: SQL | undefined;

  if (!session.isAdmin) {
    const grants = await db
      .select()
      .from(accessGrants)
      .where(principalCondition(session));

    if (grants.length === 0) {
      return { items: [], availableTags: [] };
    }

    const wholePduIds = new Set<string>();
    const specificOutletIds = new Set<string>();

    for (const g of grants) {
      const role = g.role as AccessRole;
      if (g.outletId === null) {
        wholePduIds.add(g.pduId);
        const existing = pduWideRoleMap.get(g.pduId);
        if (!existing || ROLE_RANK[role] > ROLE_RANK[existing]) {
          pduWideRoleMap.set(g.pduId, role);
        }
      } else {
        specificOutletIds.add(g.outletId);
        const existing = outletRoleMap.get(g.outletId);
        if (!existing || ROLE_RANK[role] > ROLE_RANK[existing]) {
          outletRoleMap.set(g.outletId, role);
        }
      }
    }

    const pduIdList = Array.from(wholePduIds);
    const outletIdList = Array.from(specificOutletIds);

    if (pduIdList.length > 0 && outletIdList.length > 0) {
      rbacWhere = or(
        inArray(outlets.pduId, pduIdList),
        inArray(outlets.id, outletIdList)
      );
    } else if (pduIdList.length > 0) {
      rbacWhere = inArray(outlets.pduId, pduIdList);
    } else if (outletIdList.length > 0) {
      rbacWhere = inArray(outlets.id, outletIdList);
    } else {
      return { items: [], availableTags: [] };
    }
  }

  const rows = await db
    .select({
      id: outlets.id,
      pduId: outlets.pduId,
      outletNumber: outlets.outletNumber,
      label: outlets.label,
      connectedMac: outlets.connectedMac,
      connectedDeviceName: outlets.connectedDeviceName,
      status: outlets.status,
      statusUpdatedAt: outlets.statusUpdatedAt,
      pduName: pdus.name,
      pduFqdn: pdus.fqdn,
      pduIp: pdus.ip,
      pduLocation: pdus.location,
      pduModel: pdus.model,
      pduVendorOidProfile: pdus.vendorOidProfile,
      pduTags: pdus.tags,
      pduIsOnline: pdus.isOnline,
    })
    .from(outlets)
    .innerJoin(pdus, eq(outlets.pduId, pdus.id))
    .where(rbacWhere)
    .orderBy(asc(pdus.name), asc(outlets.outletNumber));

  const tagSet = new Set<string>();
  const items: AccessibleOutletRow[] = rows.map((row) => {
    for (const t of row.pduTags ?? []) {
      if (t) tagSet.add(t);
    }
    let effectiveRole: AccessRole = "viewer";
    if (session.isAdmin) {
      effectiveRole = "pdu_power";
    } else {
      const candidates = [
        pduWideRoleMap.get(row.pduId),
        outletRoleMap.get(row.id),
      ].filter((r): r is AccessRole => Boolean(r));
      effectiveRole = highestRole(candidates) ?? "viewer";
    }
    return {
      ...row,
      effectiveRole,
    };
  });

  return {
    items,
    availableTags: Array.from(tagSet).sort(),
  };
}
