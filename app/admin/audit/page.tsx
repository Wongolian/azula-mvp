import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { AuditLogClient } from "@/components/AuditLogClient";
import { auditLogs, db, outlets, pdus } from "@/db";
import { sanitizeAuditDetails, sanitizeAuditErrorMessage } from "@/lib/audit";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const session = await getSession();

  if (!session) {
    redirect("/login?callbackUrl=%2Fadmin%2Faudit");
  }

  if (!session.isAdmin) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-zinc-200 bg-white p-8 text-center shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        <h1 className="text-lg font-semibold text-zinc-950 dark:text-white">
          Admin Access Required
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Only administrators can view the audit log.
        </p>
        <Link
          href="/"
          className="mt-5 inline-block rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-blue-500"
        >
          Return to Dashboard
        </Link>
      </div>
    );
  }

  const rows = await db
    .select({
      id: auditLogs.id,
      actorSub: auditLogs.actorSub,
      actorEmail: auditLogs.actorEmail,
      pduId: auditLogs.pduId,
      pduName: pdus.name,
      outletId: auditLogs.outletId,
      outletNumber: outlets.outletNumber,
      action: auditLogs.action,
      success: auditLogs.success,
      details: auditLogs.details,
      errorMessage: auditLogs.errorMessage,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(pdus, eq(auditLogs.pduId, pdus.id))
    .leftJoin(outlets, eq(auditLogs.outletId, outlets.id))
    .orderBy(desc(auditLogs.createdAt))
    .limit(100);

  const sanitizedRows = rows.map((row) => ({
    ...row,
    details: sanitizeAuditDetails(row.details),
    errorMessage: sanitizeAuditErrorMessage(row.errorMessage),
  }));

  return <AuditLogClient initialLogs={sanitizedRows} />;
}
