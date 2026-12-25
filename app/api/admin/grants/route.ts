import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { accessGrants, db, outlets, pdus, teams } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, requireAdmin } from "@/lib/authz";
import { assertSameOrigin, parseJsonBody } from "@/lib/security";
import { getSession } from "@/lib/session";
import { createGrantSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    requireAdmin(await getSession());
    const rows = await db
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
        createdAt: accessGrants.createdAt,
      })
      .from(accessGrants)
      .leftJoin(teams, eq(accessGrants.teamId, teams.id))
      .leftJoin(pdus, eq(accessGrants.pduId, pdus.id))
      .leftJoin(outlets, eq(accessGrants.outletId, outlets.id))
      .orderBy(desc(accessGrants.createdAt));

    return NextResponse.json({ grants: rows });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const session = requireAdmin(await getSession());
    const json = await parseJsonBody(req);
    const parsed = createGrantSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;

    const [pdu] = await db
      .select({ id: pdus.id })
      .from(pdus)
      .where(eq(pdus.id, d.pduId))
      .limit(1);

    if (!pdu) {
      return NextResponse.json({ error: "PDU not found" }, { status: 404 });
    }

    if (d.outletId) {
      const [outlet] = await db
        .select({ id: outlets.id })
        .from(outlets)
        .where(and(eq(outlets.id, d.outletId), eq(outlets.pduId, d.pduId)))
        .limit(1);
      if (!outlet) {
        return NextResponse.json(
          { error: "Outlet does not belong to the specified PDU" },
          { status: 400 }
        );
      }
    }

    if (d.principalType === "team" && d.teamId) {
      const [team] = await db
        .select({ id: teams.id })
        .from(teams)
        .where(eq(teams.id, d.teamId))
        .limit(1);
      if (!team) {
        return NextResponse.json({ error: "Team not found" }, { status: 404 });
      }
    }

    const [created] = await db
      .insert(accessGrants)
      .values({
        principalType: d.principalType,
        userSub: d.principalType === "user" ? d.userSub : null,
        teamId: d.principalType === "team" ? d.teamId : null,
        pduId: d.pduId,
        outletId: d.outletId,
        role: d.role,
      })
      .returning();

    await writeAuditLog({
      actor: session,
      pduId: created.pduId,
      outletId: created.outletId,
      action: "ADMIN_GRANT_CREATE",
      success: true,
      details: {
        grantId: created.id,
        principalType: created.principalType,
        userSub: created.userSub,
        teamId: created.teamId,
        role: created.role,
      },
    });

    return NextResponse.json({ grant: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
