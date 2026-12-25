import Link from "next/link";
import { redirect } from "next/navigation";
import { PduDetailClient } from "@/components/PduDetailClient";
import { AuthzError, getPduWithAccessibleOutlets } from "@/lib/authz";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function PduDetailPage(context: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await context.params;
  const session = await getSession();

  if (!session) {
    redirect(`/login?callbackUrl=${encodeURIComponent(`/pdu/${id}`)}`);
  }

  try {
    const data = await getPduWithAccessibleOutlets(session, id);
    return (
      <PduDetailClient
        key={session.userId}
        initialPdu={data.pdu}
        effectivePduRole={data.effectivePduRole}
        initialOutlets={data.outlets}
      />
    );
  } catch (err) {
    const message =
      err instanceof AuthzError ? err.message : "Unable to load PDU details";
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-8 text-center">
        <h1 className="text-lg font-semibold text-white">Access Denied or Not Found</h1>
        <p className="mt-2 text-sm text-slate-400">{message}</p>
        <Link
          href="/"
          className="mt-5 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
        >
          Return to Dashboard
        </Link>
      </div>
    );
  }
}
