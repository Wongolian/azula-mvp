import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/DashboardClient";
import { getAccessiblePdus, getAllAccessibleOutlets } from "@/lib/authz";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  const [outletsResult, pdusList] = await Promise.all([
    getAllAccessibleOutlets(session),
    getAccessiblePdus(session),
  ]);

  return (
    <DashboardClient
      initialOutlets={outletsResult.items}
      initialPdus={pdusList}
      availableTags={outletsResult.availableTags}
    />
  );
}
