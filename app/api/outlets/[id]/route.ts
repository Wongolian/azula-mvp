import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db, outlets } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, requireOutletPermission } from "@/lib/authz";
import { assertSameOrigin, assertUuid, parseJsonBody } from "@/lib/security";
import { getSession } from "@/lib/session";
import { assertUniqueMac } from "@/lib/uniqueness";
import { updateOutletMetadataSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(req);
    const { id } = await context.params;
    assertUuid(id, "outlet");
    const { session, outlet } = await requireOutletPermission(
      await getSession(),
      id,
      "outlet_power"
    );

    const json = await parseJsonBody(req);
    const parsed = updateOutletMetadataSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (parsed.data.connectedMac !== undefined) {
      await assertUniqueMac(parsed.data.connectedMac, {
        excludeOutletId: outlet.id,
      });
    }

    const [updated] = await db
      .update(outlets)
      .set(parsed.data)
      .where(eq(outlets.id, outlet.id))
      .returning();

    await writeAuditLog({
      actor: session,
      pduId: outlet.pduId,
      outletId: outlet.id,
      action: "OUTLET_METADATA_UPDATE",
      success: true,
      details: {
        outletNumber: outlet.outletNumber,
        updatedFields: parsed.data,
      },
    });

    return NextResponse.json({ outlet: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
