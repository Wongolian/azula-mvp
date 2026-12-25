import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { AdminConsoleClient } from "@/components/AdminConsoleClient";
import { accessGrants, db, outlets, pdus, teams } from "@/db";
import { toPublicPdu } from "@/lib/authz";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getSession();

  if (!session) {
    redirect("/login?callbackUrl=%2Fadmin");
  }

  if (!session.isAdmin) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-8 text-center">
        <h1 className="text-lg font-semibold text-white">Admin Access Required</h1>
        <p className="mt-2 text-sm text-slate-400">
          Your current account ({session.email}) does not have administrator privileges.
        </p>
        <Link
          href="/"
          className="mt-5 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
        >
          Return to Dashboard
        </Link>
      </div>
    );
  }

  const [pduRows, teamRows, grantRows] = await Promise.all([
    db.select().from(pdus).orderBy(asc(pdus.name)),
    db.select().from(teams).orderBy(asc(teams.name)),
    db
      .select({
        id: accessGrants.id,
        principalType: accessGrants.principalType,
        userSub: accessGrants.userSub,
        teamId: accessGrants.teamId,
        teamName: teams.name,
        pduId: accessGrants.pduId,
        pduName: pdus.name,
        outletId: accessGrants.outletId,
        outletNumber: outlets.outletNumber,
        outletLabel: outlets.label,
        role: accessGrants.role,
      })
      .from(accessGrants)
      .leftJoin(teams, eq(accessGrants.teamId, teams.id))
      .leftJoin(pdus, eq(accessGrants.pduId, pdus.id))
      .leftJoin(outlets, eq(accessGrants.outletId, outlets.id))
      .orderBy(desc(accessGrants.createdAt)),
  ]);

  return (
    <AdminConsoleClient
      initialPdus={pduRows.map(toPublicPdu)}
      initialTeams={teamRows}
      initialGrants={grantRows}
    />
  );
}
