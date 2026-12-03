/**
 * The first write of a person, or into a workspace, inserts their thin rows (plan 19):
 * `User` (who did it) and `Workspace` (who owns it), both keyed by Clerk ids, for the
 * foreign keys. Members and roles are never copied here: Clerk owns them.
 */
import type { Prisma } from "@/lib/generated/prisma/client";
import type { Caller } from "./types";

/**
 * Insert the caller's User and Workspace rows if missing (INSERT … ON CONFLICT DO NOTHING,
 * so two first writes at once can't collide), and say whether both are still active.
 * False: the person or the workspace is being deleted, and the caller refuses the write.
 * Call it first in every write transaction.
 */
export async function ensureCaller(tx: Prisma.TransactionClient, caller: Caller): Promise<boolean> {
  await tx.user.createMany({ data: [{ id: caller.userId }], skipDuplicates: true });
  await tx.workspace.createMany({ data: [{ id: caller.workspaceId, kind: caller.kind }], skipDuplicates: true });
  const user = await tx.user.findUniqueOrThrow({ where: { id: caller.userId }, select: { deletedAt: true } });
  const workspace = await tx.workspace.findUniqueOrThrow({ where: { id: caller.workspaceId }, select: { deletedAt: true } });
  return user.deletedAt === null && workspace.deletedAt === null;
}
