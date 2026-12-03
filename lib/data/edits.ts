/**
 * Edits of a finished ad (plan 09): queue an Edit, Background or Remove, and save which
 * version the chat shows. Every function takes the workspace and only touches its rows (plan 19)
 * (invariant 1).
 *
 * Principle: immutable versions in a tree. An edit never changes an image: its job makes a
 * new `Asset` whose `parentId` is the version it came from (`complete` in
 * `lib/jobs/transitions.ts`). Going back to a version only moves `Chat.selectedAssetId`.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { EDIT_COST, editRequest, type EditAction } from "@/lib/actions/edit";
import { PLACEHOLDER_PREFIX } from "./placeholders";
import type { Caller } from "./types";
import { charge, monthOf } from "./usage";
import { ensureCaller } from "./workspaces";

/** Invariant 10 for transactions (see lib/data/chats.ts). */
const TX_LIMITS = { maxWait: 5_000, timeout: 10_000 };

export type NewEdit = {
  chatId: string;
  /** The version to edit: an ad's id, which is the id of the job that made it. */
  adId: string;
  action: EditAction;
  /** Already validated: trimmed, at most 500 characters; empty only for Background. */
  text: string;
  /** The browser's uuid for this press. */
  idempotencyKey: string;
  /** This month's limit from the caller's plan (`getEntitlements()`), checked by the charge. */
  limit: number;
};

export type QueueEditResult =
  /** `jobIds`: the queued job to run now (on a repeat, the one still waiting, if any). */
  | { ok: true; repeat: boolean; jobIds: string[] }
  | { ok: false; reason: "not_found" | "sample" | "account_deleted" | "over_limit" };

class Refused extends Error {
  constructor(readonly reason: "not_found" | "sample" | "account_deleted" | "over_limit") {
    super(reason);
  }
}

/**
 * The finished image an ad id names, in this chat, in this workspace. Null for anything else.
 * Exported for the 16:9 fill (`renditions.ts`); every caller is scoped by `workspaceId`.
 */
export async function findVersion(db: Prisma.TransactionClient | typeof prisma, workspaceId: string, chatId: string, adId: string) {
  if (!z.uuid().safeParse(adId).success || !z.uuid().safeParse(chatId).success) return null;
  return db.asset.findFirst({
    // A result Asset exists only for a succeeded job (written in the same transaction).
    // Only a message's job makes an ad: a 16:9 fill (no message) is a rendition of one,
    // so its id can't be edited, selected, headlined or extended as if it were an ad (plan 10).
    where: { generationId: adId, chatId, workspaceId, kind: "result", generation: { is: { messageId: { not: null } } } },
    select: { id: true, publicId: true, generation: { select: { direction: true } } },
  });
}

/**
 * Save one edit request and its queued job, in one transaction: the Message (with the
 * version it edits), this month's UsageMonth row (for the job's foreign key), and one
 * Generation carrying the exact request (`editRequest`) and the source's direction, so the
 * edit keeps its ad's headline space. No network call inside (invariant 5): the source is
 * already ours in the database.
 *
 * Charged (plan 12, invariant 2): `EDIT_COST` goes on this month's count only if it stays
 * within `limit`, right after the Message, in the same transaction; if not, nothing is kept.
 *
 * Idempotent (invariant 3): a repeat key rolls back on the unique index (before the charge)
 * and returns the earlier message's job if it is still queued, so it can be re-kicked.
 */
export async function queueEdit(caller: Caller, input: NewEdit): Promise<QueueEditResult> {
  const { userId, workspaceId } = caller;
  const { chatId, adId, action, text, idempotencyKey, limit } = input;
  try {
    const jobIds = await prisma.$transaction(async (tx) => {
      if (!(await ensureCaller(tx, caller))) throw new Refused("account_deleted");

      const source = await findVersion(tx, workspaceId, chatId, adId);
      if (!source) throw new Refused("not_found");
      if (source.publicId.startsWith(PLACEHOLDER_PREFIX)) throw new Refused("sample");

      const message = await tx.message.create({
        data: { chatId, workspaceId, userId, action, text: text || null, sourceAssetId: source.id, idempotencyKey },
        select: { id: true },
      });
      const month = monthOf(new Date());
      if (!(await charge(tx, workspaceId, month, EDIT_COST, limit))) throw new Refused("over_limit");
      const job = await tx.generation.create({
        data: {
          chatId,
          workspaceId,
          userId,
          messageId: message.id,
          action,
          sourceAssetId: source.id,
          cost: EDIT_COST,
          usageMonth: month,
          idempotencyKey: `${idempotencyKey}:1`,
          // Plan 08's rule: save the exact request before it is sent; the runner sends only this.
          prompt: editRequest(action, text, idempotencyKey),
          direction: source.generation?.direction ?? null,
        },
        select: { id: true },
      });
      await tx.chat.updateMany({ where: { id: chatId, workspaceId }, data: { updatedAt: new Date() } });
      return [job.id];
    }, TX_LIMITS);
    return { ok: true, repeat: false, jobIds };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, reason: error.reason };
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;

    // This exact press was already saved. The key is looked up by workspaceId too.
    const earlier = await prisma.message.findUnique({
      where: { workspaceId_idempotencyKey: { workspaceId, idempotencyKey } },
      select: { chatId: true, generations: { where: { status: "queued" }, select: { id: true } } },
    });
    if (!earlier || earlier.chatId !== chatId) throw error;
    return { ok: true, repeat: true, jobIds: earlier.generations.map((job) => job.id) };
  }
}

/**
 * Show this version in the chat's preview: `Chat.selectedAssetId`, the one piece of
 * presentation data that changes in place (invariant 6). Free. False if the ad isn't a
 * finished one in this workspace's chat. The composite "same chat" foreign key refuses an image
 * from another chat even if this lookup were wrong.
 */
export async function selectAd(workspaceId: string, chatId: string, adId: string): Promise<boolean> {
  const version = await findVersion(prisma, workspaceId, chatId, adId);
  if (!version) return false;
  const { count } = await prisma.chat.updateMany({ where: { id: chatId, workspaceId }, data: { selectedAssetId: version.id } });
  return count === 1;
}

export type SaveHeadlineResult = { ok: true } | { ok: false; reason: "not_found" | "sample" };

/**
 * Set or clear the headline Cloudinary draws on every format of this version (plan 10).
 * Free presentation data that changes in place (invariant 6): no new image, no new
 * version, no message. `headline` is already cleaned and checked (`checkHeadline`); null
 * removes it. The CHECKs allow it only on a result, at most 80 characters.
 */
export async function saveHeadline(
  workspaceId: string,
  chatId: string,
  adId: string,
  headline: string | null,
): Promise<SaveHeadlineResult> {
  const version = await findVersion(prisma, workspaceId, chatId, adId);
  if (!version) return { ok: false, reason: "not_found" };
  if (version.publicId.startsWith(PLACEHOLDER_PREFIX)) return { ok: false, reason: "sample" };
  const { count } = await prisma.asset.updateMany({ where: { id: version.id, workspaceId, kind: "result" }, data: { headline } });
  return count === 1 ? { ok: true } : { ok: false, reason: "not_found" };
}
