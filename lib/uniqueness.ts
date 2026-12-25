import { and, eq, ne, sql } from "drizzle-orm";
import { db, outlets, pdus } from "@/db";
import { AuthzError } from "./authz";
import { DEFAULT_OUTLET_MAC_COLON, formatMacDisplay } from "./mac";

export async function assertUniqueHostname(
  fqdn: string | null | undefined,
  excludePduId?: string
): Promise<void> {
  const trimmed = fqdn?.trim();
  if (!trimmed) return;

  const cond = excludePduId
    ? and(
        sql`lower(${pdus.fqdn}) = lower(${trimmed})`,
        ne(pdus.id, excludePduId)
      )
    : sql`lower(${pdus.fqdn}) = lower(${trimmed})`;

  const [existing] = await db
    .select({ id: pdus.id, fqdn: pdus.fqdn })
    .from(pdus)
    .where(cond)
    .limit(1);

  if (existing) {
    throw new AuthzError(
      `Hostname "${trimmed}" is already assigned to another PDU.`,
      409
    );
  }
}

export async function assertUniqueMac(
  mac: string | null | undefined,
  options?: { excludePduId?: string; excludeOutletId?: string }
): Promise<void> {
  if (!mac || mac === DEFAULT_OUTLET_MAC_COLON) {
    return;
  }

  const pduCond = options?.excludePduId
    ? and(eq(pdus.macAddress, mac), ne(pdus.id, options.excludePduId))
    : eq(pdus.macAddress, mac);

  const [dupPdu] = await db
    .select({ id: pdus.id, name: pdus.name })
    .from(pdus)
    .where(pduCond)
    .limit(1);

  if (dupPdu) {
    throw new AuthzError(
      `MAC address ${formatMacDisplay(mac)} is already assigned to PDU "${dupPdu.name}".`,
      409
    );
  }

  const outletCond = options?.excludeOutletId
    ? and(eq(outlets.connectedMac, mac), ne(outlets.id, options.excludeOutletId))
    : eq(outlets.connectedMac, mac);

  const [dupOutlet] = await db
    .select({
      id: outlets.id,
      label: outlets.label,
      outletNumber: outlets.outletNumber,
    })
    .from(outlets)
    .where(outletCond)
    .limit(1);

  if (dupOutlet) {
    const targetLabel = dupOutlet.label || `Outlet #${dupOutlet.outletNumber}`;
    throw new AuthzError(
      `MAC address ${formatMacDisplay(mac)} is already assigned to outlet "${targetLabel}".`,
      409
    );
  }
}
