import { asc } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db, teams } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, requireAdmin } from "@/lib/authz";
import { assertSameOrigin, parseJsonBody } from "@/lib/security";
import { getSession } from "@/lib/session";
import { createTeamSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    requireAdmin(await getSession());
    const rows = await db.select().from(teams).orderBy(asc(teams.name));
    return NextResponse.json({ teams: rows });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const session = requireAdmin(await getSession());
    const json = await parseJsonBody(req);
    const parsed = createTeamSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(teams)
      .values({
        name: parsed.data.name,
        externalGroupId: parsed.data.externalGroupId,
      })
      .returning();

    await writeAuditLog({
      actor: session,
      action: "ADMIN_TEAM_CREATE",
      success: true,
      details: { teamId: created.id, name: created.name },
    });

    return NextResponse.json({ team: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
