/**
 * The 16:9 fill (plan 10): one generative fill per version, made once, then reused by every
 * 16:9 view, headline change and download. Every function takes the workspace (invariant 1; plan 19).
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
import type { Caller } from "./types";
import { charge, monthOf } from "./usage";
import { ensureCaller } from "./workspaces";

/** Invariant 10 for transactions (see lib/data/chats.ts). */
const TX_LIMITS = { maxWait: 5_000, timeout: 10_000 };

export type NewFill = {
  chatId: string;
  /** The version to extend: an ad's id. */
  adId: string;
  /** The browser's uuid for this press. */
  idempotencyKey: string;
  /** This month's limit from the caller's plan (`getEntitlements()`), checked by the charge. */
  limit: number;
};

export type QueueFillResult =
  /** The version's fill: the one this press queued, or the one that already existed. */
  | { ok: true; jobId: string; status: GenerationStatus; repeat: boolean }
  | { ok: false; reason: "not_found" | "sample" | "account_deleted" | "over_limit" };

class Refused extends Error {
  constructor(readonly reason: "not_found" | "sample" | "account_deleted" | "over_limit") {
    super(reason);
  }
}

/**
 * Queue this version's 16:9 fill, in one transaction: one queued Generation with no message,
 * the version as its source and the exact request it will send (`fill-v1`), then the charge
 * (plan 12): `FILL_COST` on this month's count only if it stays within `limit`.
 * No network call inside (invariant 5).
 *
 * The charge comes after the insert on purpose: a second press, a retry or a race hits P2002
 * on the insert, and the rollback takes nothing from the count, so "once" also means "paid once".
 */
export async function queueFill(caller: Caller, input: NewFill): Promise<QueueFillResult> {
  const { userId, workspaceId } = caller;
  const { chatId, adId, idempotencyKey, limit } = input;
  let sourceId: string | null = null;
  try {
    const job = await prisma.$transaction(async (tx) => {
      if (!(await ensureCaller(tx, caller))) throw new Refused("account_deleted");

      const source = await findVersion(tx, workspaceId, chatId, adId);
      if (!source) throw new Refused("not_found");
      if (source.publicId.startsWith(PLACEHOLDER_PREFIX)) throw new Refused("sample");
      sourceId = source.id;

      const month = monthOf(new Date());
      // The job's foreign key needs the month's row before the insert; the charge comes after it.
      await tx.usageMonth.createMany({ data: [{ workspaceId, month }], skipDuplicates: true });
      const job = await tx.generation.create({
        data: {
          chatId,
          workspaceId,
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
      if (!(await charge(tx, workspaceId, month, FILL_COST, limit))) throw new Refused("over_limit");
      return job;
    }, TX_LIMITS);
    return { ok: true, jobId: job.id, status: job.status, repeat: false };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, reason: error.reason };
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") || !sourceId) throw error;

    // This press was already saved, or the version already has a live or finished fill.
    // Both lookups are scoped by workspaceId, so a key can never reach another workspace's job.
    const existing = await prisma.generation.findFirst({
      where: {
        workspaceId,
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
