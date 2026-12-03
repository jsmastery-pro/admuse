/**
 * Account deletion's database side (plan 13; data-model §6: tombstone, then purge).
 * The server action runs: tombstone [transaction] → list files → delete files [network]
 * → delete the Personal workspace [transaction] → delete the Clerk user [network]. Every
 * step is safe to repeat, and the identity goes last, so a crash leaves a state the user
 * finishes by pressing Delete again.
 *
 * Plan 19: what is deleted is the person's Personal workspace (id = their user id) and
 * everything in it. Their `User` row stays as a tombstone (`deletedAt`, no personal data):
 * chats and ads they made in teams belong to the team and keep pointing at it ("Former member").
 */
import { prisma } from "@/lib/prisma";

const TX = { maxWait: 5_000, timeout: 10_000 } as const;

export type TombstoneResult = { ok: true } | { ok: false; reason: "jobs_running" };

/**
 * Mark the person and their Personal workspace deleted, unless a Personal job is still
 * queued or running (its file could appear after the purge). From here on every write
 * and job start refuses them (`account_deleted`). A person with no rows yet gets them,
 * tombstoned, so the rule holds.
 */
export async function tombstoneUser(userId: string): Promise<TombstoneResult> {
  return prisma.$transaction(async (tx) => {
    // A Generate committing at the same moment can still add jobs after this count, but
    // they never start: `claim()` refuses a tombstone (lib/jobs/transitions.ts), so no file
    // appears after the purge, and the purge deletes their rows.
    await tx.user.upsert({ where: { id: userId }, create: { id: userId }, update: {} });
    await tx.workspace.upsert({ where: { id: userId }, create: { id: userId, kind: "personal" }, update: {} });
    const live = await tx.generation.count({ where: { workspaceId: userId, status: { in: ["queued", "running"] } } });
    if (live > 0) return { ok: false, reason: "jobs_running" } as const;
    const now = new Date();
    await tx.user.updateMany({ where: { id: userId, deletedAt: null }, data: { deletedAt: now } });
    await tx.workspace.updateMany({ where: { id: userId, deletedAt: null }, data: { deletedAt: now } });
    return { ok: true } as const;
  }, TX);
}

/** Is this user part-way through deletion? (Settings says "Press Delete to finish".) */
export async function isTombstoned(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { deletedAt: true } });
  return user?.deletedAt != null;
}

/** Everything in Cloudinary a workspace's rows know about: every job's id (failed ones may have left a file) and every asset. */
export async function listWorkspaceFiles(workspaceId: string): Promise<{ generationIds: string[]; assetPublicIds: string[] }> {
  const [generations, assets] = await Promise.all([
    prisma.generation.findMany({ where: { workspaceId }, select: { id: true } }),
    prisma.asset.findMany({ where: { workspaceId }, select: { publicId: true } }),
  ]);
  return { generationIds: generations.map((g) => g.id), assetPublicIds: assets.map((a) => a.publicId) };
}

/**
 * Delete the person's Personal workspace; foreign keys cascade to its Chat, Message, Asset,
 * Generation and UsageMonth rows in one statement (data-model §6). Only a tombstoned one,
 * so a stray call can't erase a live account. The `User` row stays (see above).
 * 0 rows: already gone.
 */
export async function purgePersonalWorkspace(userId: string): Promise<number> {
  const { count } = await prisma.workspace.deleteMany({ where: { id: userId, kind: "personal", deletedAt: { not: null } } });
  return count;
}
