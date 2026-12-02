/**
 * Account deletion's database side (plan 13; data-model §6: tombstone, then purge).
 * The server action runs: tombstone [transaction] → list files → delete files [network]
 * → delete the user row [transaction] → delete the Clerk user [network]. Every step is
 * safe to repeat, and the identity goes last, so a crash leaves a state the user finishes
 * by pressing Delete again.
 */
import { prisma } from "@/lib/prisma";

const TX = { maxWait: 5_000, timeout: 10_000 } as const;

export type TombstoneResult = { ok: true } | { ok: false; reason: "jobs_running" };

/**
 * Mark the user deleted, unless a job is still queued or running (its file could appear
 * after the purge). From here on every write and job start refuses this user
 * (`account_deleted`). A user with no row yet gets one, tombstoned, so the rule holds.
 */
export async function tombstoneUser(userId: string): Promise<TombstoneResult> {
  return prisma.$transaction(async (tx) => {
    // A Generate committing at the same moment can still add jobs after this count, but
    // they never start: `claim()` refuses a tombstoned user (lib/jobs/transitions.ts), so
    // no file appears after the purge, and the purge deletes their rows.
    await tx.user.upsert({ where: { id: userId }, create: { id: userId }, update: {} });
    const live = await tx.generation.count({ where: { userId, status: { in: ["queued", "running"] } } });
    if (live > 0) return { ok: false, reason: "jobs_running" } as const;
    await tx.user.updateMany({ where: { id: userId, deletedAt: null }, data: { deletedAt: new Date() } });
    return { ok: true } as const;
  }, TX);
}

/** Is this user part-way through deletion? (Settings says "Press Delete to finish".) */
export async function isTombstoned(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { deletedAt: true } });
  return user?.deletedAt != null;
}

/** Everything in Cloudinary our rows know about: every job's id (failed ones may have left a file) and every asset. */
export async function listUserFiles(userId: string): Promise<{ generationIds: string[]; assetPublicIds: string[] }> {
  const [generations, assets] = await Promise.all([
    prisma.generation.findMany({ where: { userId }, select: { id: true } }),
    prisma.asset.findMany({ where: { userId }, select: { publicId: true } }),
  ]);
  return { generationIds: generations.map((g) => g.id), assetPublicIds: assets.map((a) => a.publicId) };
}

/**
 * Delete the user's row; foreign keys cascade to Chat, Message, Asset, Generation and
 * UsageMonth in one statement (data-model §6). Only a tombstoned user, so a stray call
 * can't erase a live account. 0 rows: already gone.
 */
export async function purgeUser(userId: string): Promise<number> {
  const { count } = await prisma.user.deleteMany({ where: { id: userId, deletedAt: { not: null } } });
  return count;
}
