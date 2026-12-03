/**
 * More ads in a saved chat (plan 15): a new round of Generate from the chat's product photo,
 * and Retry for a reply's failed ads. Every function takes the workspace and only touches
 * its rows (invariant 1; plan 19: in a team, any member can add a round or retry).
 *
 * Principle: one append-only conversation. Every press adds a Message and new jobs; nothing
 * earlier is rewritten. A round is the same shape as a chat's first Generate (message → jobs →
 * result assets), so labels, polling, charging and refunds already work for it. A failed job
 * is never re-opened (invariant 4): Retry queues new jobs under a new message.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { GENERATE_COST_PER_VARIATION } from "@/lib/actions/generate";
import { editRequest, type EditAction } from "@/lib/actions/edit";
import { CREATIVE_KEY, creativePrompts, usedAngles, type ProductInsight } from "@/lib/actions/ad-direction";
import { JOB_ORDER, MESSAGE_ORDER } from "./chats";
import { PLACEHOLDER_PREFIX } from "./placeholders";
import type { Caller } from "./types";
import { charge, monthOf } from "./usage";
import { ensureCaller } from "./workspaces";

/** Invariant 10 for transactions (see lib/data/chats.ts). */
const TX_LIMITS = { maxWait: 5_000, timeout: 10_000 };

type Reason = "not_found" | "sample" | "account_deleted" | "over_limit" | "nothing_failed";

class Refused extends Error {
  constructor(readonly reason: Reason) {
    super(reason);
  }
}

export type QueueResult =
  /** `jobIds`: the queued jobs to run now (on a repeat, those still waiting, if any). */
  | { ok: true; repeat: boolean; jobIds: string[] }
  | { ok: false; reason: Reason };

/** The chat's product photo: its first upload. One chat, one photo (plan 06). */
async function findPhoto(db: Prisma.TransactionClient | typeof prisma, workspaceId: string, chatId: string) {
  return db.asset.findFirst({
    where: { chatId, workspaceId, kind: "upload" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, publicId: true },
  });
}

/**
 * The product photo of this workspace's chat, for `confirmUpload` before a round's transaction
 * (invariant 5). Null if the chat isn't in this workspace or has no photo; `sample` for a
 * seeded chat, whose photo is a placeholder, not a Cloudinary file.
 */
export async function chatPhoto(workspaceId: string, chatId: string): Promise<{ publicId: string; sample: boolean } | null> {
  if (!z.uuid().safeParse(chatId).success) return null;
  const photo = await findPhoto(prisma, workspaceId, chatId);
  return photo ? { publicId: photo.publicId, sample: photo.publicId.startsWith(PLACEHOLDER_PREFIX) } : null;
}

/** How many ads a round makes when the chat has no earlier round to copy (plan 06's chats). */
const DEFAULT_ROUND = 2;

export type NewRound = {
  chatId: string;
  /** Already validated (1 to 500 characters, usable words). */
  prompt: string;
  /** The browser's uuid for this press of Generate. */
  idempotencyKey: string;
  /** From the caller's plan (`getEntitlements()`). */
  limit: number;
  maxVariations: number;
  /** What AI Vision saw in the photo, read before the transaction; null if it isn't there. */
  insight: ProductInsight | null;
};

/**
 * Save one more round of Generate in a saved chat, in one transaction: the Message (no photo:
 * the chat already shows it), the charge, and one queued job per ad, each from the chat's
 * photo with the current creative brief. Then bump the chat so it rises in the sidebar.
 *
 * Round size = the chat's first round, capped by the plan (Free 2; Pro 2 or 4): the server
 * decides it from the database, never from the browser. Territories the chat's earlier rounds
 * used go last (`usedAngles`), so a new round brings new ideas.
 *
 * Charged like a new chat (plan 12): right after the Message, whose unique key stops a repeat
 * before it pays; a charge that doesn't fit rolls everything back. Idempotent (invariant 3).
 */
export async function queueRound(caller: Caller, input: NewRound): Promise<QueueResult> {
  const { userId, workspaceId } = caller;
  const { chatId, prompt, idempotencyKey, limit, maxVariations, insight } = input;
  if (!z.uuid().safeParse(chatId).success) return { ok: false, reason: "not_found" };
  try {
    const jobIds = await prisma.$transaction(async (tx) => {
      if (!(await ensureCaller(tx, caller))) throw new Refused("account_deleted");
      const photo = await findPhoto(tx, workspaceId, chatId);
      if (!photo) throw new Refused("not_found");
      if (photo.publicId.startsWith(PLACEHOLDER_PREFIX)) throw new Refused("sample");

      // The chat's Generate jobs so far: the first round's size, and the territories used.
      const earlier = await tx.message.findMany({
        where: { chatId, workspaceId, action: "generate" },
        orderBy: MESSAGE_ORDER,
        select: { generations: { orderBy: JOB_ORDER, select: { prompt: true } } },
      });
      const firstRound = earlier.find((message) => message.generations.length > 0)?.generations.length ?? DEFAULT_ROUND;
      const size = Math.max(1, Math.min(firstRound, maxVariations));
      const used = usedAngles(earlier.flatMap((message) => message.generations.map((job) => job.prompt)));

      const message = await tx.message.create({
        data: { chatId, workspaceId, userId, action: "generate", text: prompt.trim(), idempotencyKey },
        select: { id: true },
      });
      const month = monthOf(new Date());
      if (!(await charge(tx, workspaceId, month, size * GENERATE_COST_PER_VARIATION, limit))) throw new Refused("over_limit");

      const prompts = creativePrompts(prompt, idempotencyKey, size, insight, used);
      const jobs = await tx.generation.createManyAndReturn({
        data: prompts.map((jobPrompt, i) => ({
          // Plan 08: the exact prompt this job will send, saved before it is sent.
          direction: CREATIVE_KEY,
          prompt: jobPrompt,
          chatId,
          workspaceId,
          userId,
          messageId: message.id,
          action: "generate" as const,
          sourceAssetId: photo.id,
          cost: GENERATE_COST_PER_VARIATION,
          usageMonth: month,
          idempotencyKey: `${idempotencyKey}:${i + 1}`,
        })),
        select: { id: true },
      });
      await tx.chat.updateMany({ where: { id: chatId, workspaceId }, data: { updatedAt: new Date() } });
      return jobs.map((job) => job.id);
    }, TX_LIMITS);
    return { ok: true, repeat: false, jobIds };
  } catch (error) {
    return repeatOf(workspaceId, chatId, idempotencyKey, error);
  }
}

export type NewRetry = {
  chatId: string;
  /** The user message whose reply has failed ads. */
  messageId: string;
  /** The browser's uuid for this press of Retry. */
  idempotencyKey: string;
  limit: number;
};

/**
 * Retry a reply's failed ads: a new Message copying the original request (action, words,
 * source version), and one new job per failed ad, charged again, in one transaction. The
 * failed jobs stay failed (invariant 4): their refunds are already final.
 *
 * A Generate job copies its saved prompt and direction exactly (the same idea, tried again).
 * An Edit, Background or Remove re-derives its request with the new press key, as a new
 * press would (Background's seed comes from the key).
 */
export async function queueRetry(caller: Caller, input: NewRetry): Promise<QueueResult> {
  const { userId, workspaceId } = caller;
  const { chatId, messageId, idempotencyKey, limit } = input;
  if (!z.uuid().safeParse(chatId).success || !z.uuid().safeParse(messageId).success) return { ok: false, reason: "not_found" };
  try {
    const jobIds = await prisma.$transaction(async (tx) => {
      if (!(await ensureCaller(tx, caller))) throw new Refused("account_deleted");
      const original = await tx.message.findFirst({
        where: { id: messageId, chatId, workspaceId },
        select: {
          action: true,
          text: true,
          sourceAssetId: true,
          generations: {
            where: { status: "failed" },
            orderBy: JOB_ORDER,
            select: { action: true, prompt: true, direction: true, sourceAssetId: true, cost: true, sourceAsset: { select: { publicId: true } } },
          },
        },
      });
      if (!original) throw new Refused("not_found");
      const failed = original.generations;
      if (failed.length === 0) throw new Refused("nothing_failed");
      if (failed.some((job) => job.sourceAsset.publicId.startsWith(PLACEHOLDER_PREFIX))) throw new Refused("sample");

      const message = await tx.message.create({
        data: { chatId, workspaceId, userId, action: original.action, text: original.text, sourceAssetId: original.sourceAssetId, idempotencyKey },
        select: { id: true },
      });
      const month = monthOf(new Date());
      const cost = failed.reduce((sum, job) => sum + job.cost, 0);
      if (!(await charge(tx, workspaceId, month, cost, limit))) throw new Refused("over_limit");

      const jobs = await tx.generation.createManyAndReturn({
        data: failed.map((job, i) => ({
          chatId,
          workspaceId,
          userId,
          messageId: message.id,
          action: job.action,
          sourceAssetId: job.sourceAssetId,
          cost: job.cost,
          usageMonth: month,
          idempotencyKey: `${idempotencyKey}:${i + 1}`,
          direction: job.direction,
          prompt:
            job.action === "generate"
              ? job.prompt
              : editRequest(job.action as EditAction, original.text ?? "", idempotencyKey),
        })),
        select: { id: true },
      });
      await tx.chat.updateMany({ where: { id: chatId, workspaceId }, data: { updatedAt: new Date() } });
      return jobs.map((job) => job.id);
    }, TX_LIMITS);
    return { ok: true, repeat: false, jobIds };
  } catch (error) {
    return repeatOf(workspaceId, chatId, idempotencyKey, error);
  }
}

/**
 * A refusal, or a repeat of a press that was already saved: the Message's unique key rolled
 * the transaction back before it paid. Return that press's jobs still queued, so a crash
 * between the commit and `after()` doesn't strand them. Looked up by `workspaceId` too.
 */
async function repeatOf(workspaceId: string, chatId: string, idempotencyKey: string, error: unknown): Promise<QueueResult> {
  if (error instanceof Refused) return { ok: false, reason: error.reason };
  if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
  const earlier = await prisma.message.findUnique({
    where: { workspaceId_idempotencyKey: { workspaceId, idempotencyKey } },
    select: { chatId: true, generations: { where: { status: "queued" }, select: { id: true } } },
  });
  if (!earlier || earlier.chatId !== chatId) throw error;
  return { ok: true, repeat: true, jobIds: earlier.generations.map((job) => job.id) };
}
