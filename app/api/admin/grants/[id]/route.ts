import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { accessGrants, db } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, requireAdmin } from "@/lib/authz";
import { assertSameOrigin, assertUuid } from "@/lib/security";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(req);
    const { id } = await context.params;
    assertUuid(id, "grant");
    const session = requireAdmin(await getSession());

    const [existing] = await db
      .select()
      .from(accessGrants)
      .where(eq(accessGrants.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Access grant not found" }, { status: 404 });
    }

    await db.delete(accessGrants).where(eq(accessGrants.id, id));

    await writeAuditLog({
      actor: session,
      pduId: existing.pduId,
      outletId: existing.outletId,
      action: "ADMIN_GRANT_DELETE",
      success: true,
      details: {
        grantId: id,
        principalType: existing.principalType,
        userSub: existing.userSub,
        teamId: existing.teamId,
        role: existing.role,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
