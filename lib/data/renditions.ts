/**
 * The 16:9 fill (plan 10): one generative fill per version, made once, then reused by every
 * 16:9 view, headline change and download. Every function takes `userId` (invariant 1).
 *
 * Principle: *let the database enforce "once"*. Code never reads "is there a fill?" and
 * then writes one (two presses at once would both see none). It just inserts. The partial
 * unique index `Generation_one_rendition_key` allows one queued, running or succeeded fill
 * per source image, so a second press, a retry or a race gets P2002 and is handed the job
 * that already exists. A failed fill drops out of the index, so it can be tried again.
 */
import { prisma } from "@/lib/prisma";
import { Prisma, type GenerationStatus } from "@/lib/generated/prisma/client";
import { fillRequest } from "@/lib/actions/ad-direction";
import { FILL_COST } from "@/lib/actions/fill";
import { findVersion } from "./edits";
import { PLACEHOLDER_PREFIX } from "./placeholders";
import { monthOf } from "./usage";

/** Invariant 10 for transactions (see lib/data/chats.ts). */
const TX_LIMITS = { maxWait: 5_000, timeout: 10_000 };

export type NewFill = {
  chatId: string;
  /** The version to extend: an ad's id. */
  adId: string;
  /** The browser's uuid for this press. */
  idempotencyKey: string;
};

export type QueueFillResult =
  /** The version's fill: the one this press queued, or the one that already existed. */
  | { ok: true; jobId: string; status: GenerationStatus; repeat: boolean }
  | { ok: false; reason: "not_found" | "sample" | "account_deleted" };

class Refused extends Error {
  constructor(readonly reason: "not_found" | "sample" | "account_deleted") {
    super(reason);
  }
}

/**
 * Queue this version's 16:9 fill, in one transaction: this month's `UsageMonth` row (for the
 * job's foreign key; lesson 10 adds the conditional charge here) and one queued Generation
 * with no message, the version as its source, and the exact request it will send (`fill-v1`).
 * No network call inside (invariant 5).
 */
export async function queueFill(userId: string, input: NewFill): Promise<QueueFillResult> {
  const { chatId, adId, idempotencyKey } = input;
  let sourceId: string | null = null;
  try {
    const job = await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { deletedAt: true } });
      if (!user) throw new Refused("not_found");
      if (user.deletedAt) throw new Refused("account_deleted");

      const source = await findVersion(tx, userId, chatId, adId);
      if (!source) throw new Refused("not_found");
      if (source.publicId.startsWith(PLACEHOLDER_PREFIX)) throw new Refused("sample");
      sourceId = source.id;

      const month = monthOf(new Date());
      await tx.usageMonth.createMany({ data: [{ userId, month }], skipDuplicates: true });
      return tx.generation.create({
        data: {
          chatId,
          userId,
          messageId: null,
          action: "fill",
          sourceAssetId: source.id,
          cost: FILL_COST,
          usageMonth: month,
          idempotencyKey,
          // Plan 08's rule: save the exact request before it is sent; the runner sends only this.
          prompt: fillRequest(),
        },
        select: { id: true, status: true },
      });
    }, TX_LIMITS);
    return { ok: true, jobId: job.id, status: job.status, repeat: false };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, reason: error.reason };
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") || !sourceId) throw error;

    // This press was already saved, or the version already has a live or finished fill.
    // Both lookups are scoped by userId, so a key can never reach another user's job.
    const existing = await prisma.generation.findFirst({
      where: {
        userId,
        action: "fill",
        OR: [{ idempotencyKey }, { sourceAssetId: sourceId, status: { in: ["queued", "running", "succeeded"] } }],
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, status: true },
    });
    if (!existing) throw error;
    return { ok: true, jobId: existing.id, status: existing.status, repeat: true };
  }
}
