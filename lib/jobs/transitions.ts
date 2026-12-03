/**
 * Every status change a job can make (invariant 4: queued → running → succeeded | failed).
 *
 * Principle: the row is the queue, and each change is a compare-and-set. Every write
 * says which status it expects (`updateMany … where status = …`); if 0 rows change,
 * someone else (a second runner, a retry, the sweeper) already moved the job, and the
 * caller stops. Nothing here makes a network call (invariant 5): the runner calls
 * Cloudinary between these short writes, never inside them.
 *
 * Every function takes the job's `workspaceId` as well as its id (invariant 1; plan 19), so
 * even an internal caller can only move its own workspace's rows.
 */
import { prisma } from "@/lib/prisma";
import type { StoredResult } from "@/lib/cloudinary/generation";

/** Invariant 10 for transactions (see lib/data/chats.ts). */
const TX_LIMITS = { maxWait: 5_000, timeout: 10_000 };

/** `Generation.error` holds at most 300 characters (a CHECK); details go to the server log. */
const ERROR_MAX = 300;

/**
 * queued → running. Returns false if the job isn't queued any more, or the person who pressed
 * or the workspace is being deleted (data model §6: no new work for a tombstone).
 */
export async function claim(workspaceId: string, jobId: string): Promise<boolean> {
  const { count } = await prisma.generation.updateMany({
    where: { id: jobId, workspaceId, status: "queued", user: { deletedAt: null }, workspace: { deletedAt: null } },
    data: { status: "running", startedAt: new Date() },
  });
  return count === 1;
}

/** Remember Cloudinary's task id, once, while the job runs. */
export async function saveTask(workspaceId: string, jobId: string, taskId: string): Promise<boolean> {
  const { count } = await prisma.generation.updateMany({
    where: { id: jobId, workspaceId, status: "running", providerTaskId: null },
    data: { providerTaskId: taskId },
  });
  return count === 1;
}

/**
 * running → succeeded, together with its result Asset (a CHECK can't look across tables,
 * so both are written in one transaction: a succeeded job always has its image).
 * The new ad is selected only if the chat shows nothing yet or still shows the image it
 * was made from, so a slow job never overrides the user's own pick. A job without a
 * message (a 16:9 fill, plan 10) is a rendition of an ad, not a new ad: never selected.
 */
export async function complete(workspaceId: string, jobId: string, result: StoredResult): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.generation.updateMany({
      where: { id: jobId, workspaceId, status: "running" },
      data: { status: "succeeded", finishedAt: new Date() },
    });
    if (count === 0) return false;

    const job = await tx.generation.findUniqueOrThrow({
      where: { id: jobId },
      select: { chatId: true, userId: true, sourceAssetId: true, messageId: true },
    });
    const asset = await tx.asset.create({
      data: {
        chatId: job.chatId,
        workspaceId,
        // The result is by whoever pressed (in a team, maybe not the chat's starter).
        userId: job.userId,
        kind: "result",
        parentId: job.sourceAssetId,
        generationId: jobId,
        publicId: result.publicId,
        cloudinaryAssetId: result.cloudinaryAssetId,
        width: result.width,
        height: result.height,
        bytes: result.bytes,
        format: result.format,
      },
      select: { id: true },
    });
    if (job.messageId === null) return true;
    await tx.chat.updateMany({
      where: {
        id: job.chatId,
        workspaceId,
        OR: [{ selectedAssetId: null }, { selectedAssetId: job.sourceAssetId }],
      },
      data: { selectedAssetId: asset.id },
    });
    return true;
  }, TX_LIMITS);
}

/**
 * queued | running → failed, and refund what the job cost to the month it was charged,
 * in the same transaction. A second fail (or a fail after complete) changes 0 rows and
 * refunds nothing, so a job is refunded at most once.
 */
export async function fail(workspaceId: string, jobId: string, reason: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const [job] = await tx.generation.updateManyAndReturn({
      where: { id: jobId, workspaceId, status: { in: ["queued", "running"] } },
      data: { status: "failed", error: reason.slice(0, ERROR_MAX) || "failed", finishedAt: new Date() },
      select: { cost: true, usageMonth: true },
    });
    if (!job) return false;

    if (job.cost > 0) {
      await tx.usageMonth.updateMany({
        where: { workspaceId, month: job.usageMonth },
        data: { used: { decrement: job.cost } },
      });
    }
    return true;
  }, TX_LIMITS);
}
