import { redirect } from "next/navigation";
import { PocketIdMockClient } from "@/components/PocketIdMockClient";
import { getPocketIdConfig, sanitizeCallbackUrl } from "@/lib/pocket-id";
import { getSession, isMockAuthEnabled, MOCK_ACCOUNTS } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function PocketIdSsoPage(context: {
  searchParams: Promise<{ callbackUrl?: string | string[] }>;
}) {
  const [session, params, mockAuthEnabled] = await Promise.all([
    getSession(),
    context.searchParams,
    Promise.resolve(isMockAuthEnabled()),
  ]);

  const callbackUrl = sanitizeCallbackUrl(params.callbackUrl);

  if (session) {
    redirect(callbackUrl);
  }

  const pocketId = getPocketIdConfig();
  const personas = Object.values(MOCK_ACCOUNTS);

  return (
    <PocketIdMockClient
      issuer={pocketId.issuer}
      clientId={pocketId.clientId}
      callbackUrl={callbackUrl}
      mockAuthEnabled={mockAuthEnabled}
      personas={personas}
    />
  );
}
