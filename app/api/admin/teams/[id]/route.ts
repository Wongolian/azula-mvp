import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db, teams } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, requireAdmin } from "@/lib/authz";
import { assertSameOrigin, assertUuid, parseJsonBody } from "@/lib/security";
import { getSession } from "@/lib/session";
import { updateTeamSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(req);
    const { id } = await context.params;
    assertUuid(id, "team");
    const session = requireAdmin(await getSession());

    const json = await parseJsonBody(req);
    const parsed = updateTeamSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(teams)
      .set(parsed.data)
      .where(eq(teams.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Team not found" }, { status: 404 });
    }

    await writeAuditLog({
      actor: session,
      action: "ADMIN_TEAM_UPDATE",
      success: true,
      details: { teamId: updated.id, name: updated.name },
    });

    return NextResponse.json({ team: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(req);
    const { id } = await context.params;
    assertUuid(id, "team");
    const session = requireAdmin(await getSession());

    const [existing] = await db
      .select()
      .from(teams)
      .where(eq(teams.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Team not found" }, { status: 404 });
    }

    await db.delete(teams).where(eq(teams.id, id));

    await writeAuditLog({
      actor: session,
      action: "ADMIN_TEAM_DELETE",
      success: true,
      details: { teamId: id, name: existing.name },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
