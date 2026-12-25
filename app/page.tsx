import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/DashboardClient";
import type { SortDir, SortKey } from "@/components/dashboard/types";
import {
  getAccessibleOutletsPaginated,
  getAccessiblePdusPaginated,
} from "@/lib/authz";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstParam(val: string | string[] | undefined): string {
  return Array.isArray(val) ? (val[0] ?? "") : (val ?? "");
}

const VALID_SORT_KEYS = new Set<SortKey>([
  "label",
  "pdu",
  "mac",
  "outlet",
  "location",
  "status",
  "device",
]);
const VALID_PAGE_SIZES = new Set([10, 25, 50, 100]);

export default async function HomePage({ searchParams }: HomePageProps) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  const sp = await searchParams;
  const view = firstParam(sp.view) === "pdus" ? "pdus" : "outlets";
  const q = firstParam(sp.q);
  const rawStatus = firstParam(sp.status);
  const status =
    rawStatus === "ON" || rawStatus === "OFF" || rawStatus === "UNKNOWN"
      ? rawStatus
      : "ALL";
  const tag = firstParam(sp.tag);

  const rawSortKey = firstParam(sp.sortKey) as SortKey;
  const sortKey: SortKey = VALID_SORT_KEYS.has(rawSortKey) ? rawSortKey : "pdu";
  const sortDir: SortDir = firstParam(sp.sortDir) === "desc" ? "desc" : "asc";

  const parsedPage = Number(firstParam(sp.page));
  const page =
    Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const parsedPageSize = Number(firstParam(sp.pageSize));
  const pageSize = VALID_PAGE_SIZES.has(parsedPageSize) ? parsedPageSize : 25;

  const [outletsPage, pdusPage] = await Promise.all([
    getAccessibleOutletsPaginated(session, {
      q: q || undefined,
      status: status === "ALL" ? undefined : status,
      tag: tag || undefined,
      sortKey,
      sortDir,
      page: view === "outlets" ? page : 1,
      pageSize,
    }),
    getAccessiblePdusPaginated(session, {
      q: q || undefined,
      tag: tag || undefined,
      page: view === "pdus" ? page : 1,
      pageSize,
    }),
  ]);

  return (
    <DashboardClient
      key={session.userId}
      initialOutletsPage={outletsPage}
      initialPdusPage={pdusPage}
      initialView={view}
      initialQuery={q}
      initialStatus={status}
      initialTag={tag}
      initialSortKey={sortKey}
      initialSortDir={sortDir}
      initialPageSize={pageSize}
    />
  );
}
