import { cache } from "react";
import { inArray } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, teams } from "@/db";
import {
  decryptSessionPayload,
  getPocketIdConfig,
  OIDC_SESSION_COOKIE_NAME,
  type OidcSessionPayload,
} from "./pocket-id";

export interface SessionUser {
  userId: string;
  email: string;
  name: string;
  isAdmin: boolean;
  teamIds: string[];
}

export interface MockAccountDefinition {
  key: "admin" | "ops" | "dev";
  userId: string;
  email: string;
  name: string;
  isAdmin: boolean;
  externalGroupIds: string[];
  description: string;
}

export const MOCK_COOKIE_NAME = "azula_mock_user";

export const MOCK_ACCOUNTS: Record<MockAccountDefinition["key"], MockAccountDefinition> = {
  admin: {
    key: "admin",
    userId: "mock-sub-admin",
    email: "admin@azula.local",
    name: "Alex Rivera (Admin)",
    isAdmin: true,
    externalGroupIds: ["group-netops"],
    description:
      "Full system administrator across all PDUs, credentials, teams, grants, and audit logs.",
  },
  ops: {
    key: "ops",
    userId: "mock-sub-ops",
    email: "ops@azula.local",
    name: "Jordan Chen (Team Operator)",
    isAdmin: false,
    externalGroupIds: ["group-netops"],
    description:
      "Member of NetOps Team (pdu_power on Rack A1, outlet_power on Rack B2).",
  },
  dev: {
    key: "dev",
    userId: "mock-sub-dev",
    email: "dev@azula.local",
    name: "Sam Patel (Individual User)",
    isAdmin: false,
    externalGroupIds: [],
    description:
      "Individual grants: outlet_power on Rack A1 outlets 1-2, viewer on Rack B2.",
  },
};

export function isMockAuthEnabled(): boolean {
  return process.env.ENABLE_MOCK_AUTH === "true";
}

async function resolveTeamIdsForGroups(externalGroupIds: string[]): Promise<string[]> {
  if (externalGroupIds.length === 0) return [];
  try {
    const matchedTeams = await db
      .select({ id: teams.id })
      .from(teams)
      .where(inArray(teams.externalGroupId, externalGroupIds));
    return matchedTeams.map((t) => t.id);
  } catch {
    return [];
  }
}

/**
 * Resolves the current authenticated user session (deduplicated per request).
 * Prefers the signed Pocket ID OIDC session cookie (`azula_session`), then falls
 * back to `azula_mock_user` when `ENABLE_MOCK_AUTH="true"`.
 */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();

  const oidcToken = cookieStore.get(OIDC_SESSION_COOKIE_NAME)?.value;
  if (oidcToken) {
    const payload = decryptSessionPayload<OidcSessionPayload>(oidcToken);
    if (payload && payload.exp > Date.now()) {
      const config = getPocketIdConfig();
      const teamIds = await resolveTeamIdsForGroups(payload.groups);
      return {
        userId: payload.userId,
        email: payload.email,
        name: payload.name,
        isAdmin: payload.groups.includes(config.adminGroup),
        teamIds,
      };
    }
  }

  if (!isMockAuthEnabled()) {
    return null;
  }

  const selectedKey = cookieStore.get(MOCK_COOKIE_NAME)?.value as
    | MockAccountDefinition["key"]
    | undefined;

  if (!selectedKey || !(selectedKey in MOCK_ACCOUNTS)) {
    return null;
  }

  const account = MOCK_ACCOUNTS[selectedKey];
  const teamIds = await resolveTeamIdsForGroups(account.externalGroupIds);

  return {
    userId: account.userId,
    email: account.email,
    name: account.name,
    isAdmin: account.isAdmin,
    teamIds,
  };
});
