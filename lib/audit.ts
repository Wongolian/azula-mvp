import { auditLogs, db } from "@/db";
import type { SessionUser } from "./session";

export interface AuditLogInput {
  actor: Pick<SessionUser, "userId" | "email">;
  pduId?: string | null;
  outletId?: string | null;
  action: string;
  success: boolean;
  details?: Record<string, unknown> | null;
  errorMessage?: string | null;
}

export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  await db.insert(auditLogs).values({
    actorSub: input.actor.userId,
    actorEmail: input.actor.email,
    pduId: input.pduId ?? null,
    outletId: input.outletId ?? null,
    action: input.action,
    success: input.success,
    details: input.details ?? null,
    errorMessage: input.errorMessage ?? null,
  });
}
