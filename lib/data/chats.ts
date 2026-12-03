/**
 * Chat reads from Postgres. Every function takes the workspace and only returns that
 * workspace's data (invariant 1; plan 19): another workspace's chat, a missing chat and a
 * malformed id all come back as null, so the page shows the same 404 for each.
 *
 * Ownership is the first filter of every query (`where: { workspaceId }`). Messages,
 * generations and assets are reached through the chat, and the database's composite
 * "same chat" keys guarantee they share its `workspaceId`. `userId` on a row only says who
 * did it: in a team, teammates write into the same chats.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { Prisma, type MessageAction } from "@/lib/generated/prisma/client";
import type { ConfirmedPhoto } from "@/lib/cloudinary/uploads";
import { GENERATE_COST_PER_VARIATION } from "@/lib/actions/generate";
import { CREATIVE_KEY, creativePrompts } from "@/lib/actions/ad-direction";
import { chatTitle } from "@/lib/validation";
import type { Ad, AdAction, Caller, Chat, ChatSummary, Message } from "./types";
import { altFor, toFormats, toProductPhoto } from "./images";
import { charge, monthOf } from "./usage";
import { ensureCaller } from "./workspaces";

/**
 * The workspace's chats, newest first. Uses the index `Chat(workspaceId, updatedAt DESC)`.
 * `since` (plan 12): only chats active since then, for Free's history (`historySince`).
 */
export async function listChats(workspaceId: string, since: Date | null = null): Promise<ChatSummary[]> {
  const chats = await prisma.chat.findMany({
    where: { workspaceId, ...(since ? { updatedAt: { gte: since } } : {}) },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      updatedAt: true,
      // The thumbnail is derived: the chat's first upload.
      assets: { where: { kind: "upload" }, orderBy: { createdAt: "asc" }, take: 1, select: { publicId: true } },
    },
  });

  return chats.map((chat) => ({
    id: chat.id,
    title: chat.title,
    updatedAt: chat.updatedAt.toISOString(),
    thumbnail: chat.assets[0] ? toProductPhoto(chat.assets[0]) : null,
  }));
}

/** Chat ids are uuids. Anything else can't exist, so it never reaches Postgres (invariant 9). */
const ChatId = z.uuid();

/** One chat with its messages, or null if it doesn't exist or isn't in this workspace. */
export async function getChat(workspaceId: string, chatId: string): Promise<Chat | null> {
  const id = ChatId.safeParse(chatId);
  if (!id.success) return null;

  const chat = await prisma.chat.findFirst({
    where: { id: id.data, workspaceId },
    select: {
      id: true,
      title: true,
      updatedAt: true,
      selectedAsset: { select: { generationId: true } },
      messages: {
        orderBy: MESSAGE_ORDER,
        select: {
          id: true,
          userId: true,
          action: true,
          text: true,
          createdAt: true,
          photoAsset: { select: { publicId: true } },
          sourceAsset: { select: { generationId: true } },
          generations: { orderBy: JOB_ORDER, select: JOB_FIELDS },
        },
      },
    },
  });
  if (!chat) return null;

  const messages: Message[] = chat.messages.flatMap((message): Message[] => {
    const user: Message = {
      id: message.id,
      role: "user",
      authorId: message.userId,
      createdAt: message.createdAt.toISOString(),
      text: message.text ?? ACTION_LABELS[message.action],
      photo: message.photoAsset ? toProductPhoto(message.photoAsset) : null,
      // An ad's id is its Generation id, so "Edit of ad 1" points at the job that made the source.
      editOfAdId: message.sourceAsset?.generationId ?? null,
    };
    if (message.generations.length === 0) return [user];

    // No language model: the assistant's reply is derived from this message's jobs, never stored.
    const reply: Message = {
      id: `${message.id}:reply`,
      role: "assistant",
      messageId: message.id,
      action: message.action,
      createdAt: message.generations[0].createdAt.toISOString(),
      ads: message.generations.map(toAd),
    };
    return [user, reply];
  });

  return {
    id: chat.id,
    title: chat.title,
    updatedAt: chat.updatedAt.toISOString(),
    selectedAdId: chat.selectedAsset?.generationId ?? null,
    messages,
  };
}

/** A chat's messages, oldest first. Ad names depend on it (`labels.ts`), so every reader shares it. */
export const MESSAGE_ORDER = [{ createdAt: "asc" }, { id: "asc" }] satisfies Prisma.MessageOrderByWithRelationInput[];

/** A message's jobs, in the order they were made ("Ad 1", "Ad 2", …). */
export const JOB_ORDER = [{ createdAt: "asc" }, { id: "asc" }] satisfies Prisma.GenerationOrderByWithRelationInput[];
const JOB_FIELDS = {
  id: true,
  status: true,
  action: true,
  createdAt: true,
  // Where the headline goes (plan 08's direction; edits inherit it, plan 09).
  direction: true,
  // An edit's source is a result Asset; its generationId is the parent ad's id (plan 09).
  sourceAsset: { select: { generationId: true } },
  result: {
    select: {
      publicId: true,
      headline: true,
      // This version's 16:9 fill (plan 10): the latest one. The one-rendition index allows
      // only one that isn't failed, so a newer one exists only after a failure.
      generationsFrom: {
        where: { action: "fill" },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { status: true, result: { select: { publicId: true } } },
      },
    },
  },
} satisfies Prisma.GenerationSelect;

/** One job → one ad tile. Only a succeeded job has images, and only through signed URLs. */
function toAd(job: Prisma.GenerationGetPayload<{ select: typeof JOB_FIELDS }>): Ad {
  const fill = job.result?.generationsFrom[0] ?? null;
  return {
    id: job.id,
    status: job.status,
    // Message jobs are never fill or upscale (a CHECK), so this is one of the four actions.
    action: job.action as AdAction,
    parentId: job.sourceAsset.generationId,
    alt: altFor(job.result),
    headline: job.result?.headline ?? null,
    fill: fill?.status ?? null,
    formats:
      job.status === "succeeded" && job.result
        ? toFormats({
            adId: job.id,
            publicId: job.result.publicId,
            headline: job.result.headline,
            direction: job.direction,
            fillPublicId: fill?.status === "succeeded" ? (fill.result?.publicId ?? null) : null,
          })
        : null,
  };
}

const MessageId = z.uuid();

/**
 * The ads of one message, for the studio's status poll (plan 07): null if the message
 * doesn't exist or isn't in this workspace (the route answers both with the same 404).
 */
export async function getMessageAds(workspaceId: string, messageId: string): Promise<Ad[] | null> {
  const id = MessageId.safeParse(messageId);
  if (!id.success) return null;

  const message = await prisma.message.findFirst({
    where: { id: id.data, workspaceId },
    select: { generations: { orderBy: JOB_ORDER, select: JOB_FIELDS } },
  });
  return message ? message.generations.map(toAd) : null;
}

/** What a pill message without typed text says in the conversation. */
const ACTION_LABELS: Record<MessageAction, string> = {
  generate: "Generate",
  edit: "Edit",
  background: "Background",
  remove: "Remove",
};

/* Writes */

export type NewChat = {
  /** A photo `confirmUpload` checked with Cloudinary for this same workspace. */
  photo: ConfirmedPhoto;
  /** Already validated (1 to 500 characters). */
  prompt: string;
  /** How many ads to make, already checked against the plan's limit. */
  variations: number;
  /** The browser's uuid for this press of Generate. */
  idempotencyKey: string;
  /** This month's limit from the caller's plan (`getEntitlements()`), checked by the charge. */
  limit: number;
};

export type NewChatResult =
  /** `jobIds`: the queued jobs to run now (on a repeat, those still waiting, if any). */
  | { ok: true; chatId: string; repeat: boolean; jobIds: string[] }
  | { ok: false; reason: "photo_in_use" | "account_deleted" | "over_limit" };

class AccountDeleted extends Error {}
/** The charge didn't fit: thrown inside the transaction so nothing it wrote is kept. */
class OverLimit extends Error {}

/** Invariant 10 for transactions: 5 s to get a connection and BEGIN (Prisma's default 2 s is too tight for a remote database), 10 s to finish. */
const TX_LIMITS = { maxWait: 5_000, timeout: 10_000 };

/**
 * Save a new chat with its product photo, first prompt and its queued jobs, in one
 * transaction: User and Workspace (inserted on the first write), Chat, the upload Asset, the generate
 * Message, this month's UsageMonth row (for the jobs' foreign key) and one queued
 * Generation per variation. Either all exist or none do. No network call happens
 * inside (invariant 5): the caller confirmed the photo before, and runs the jobs after.
 *
 * The charge (plan 12, invariant 2): each job costs `GENERATE_COST_PER_VARIATION`, and
 * `charge()` adds them to this month's count only if it stays within `limit`, in the same
 * transaction, right after the Message (whose unique key stops a repeat before it pays) and
 * before the jobs (whose foreign key needs the month's row). If it doesn't fit, everything
 * rolls back: no chat, no message, no jobs. A failed job is refunded by `fail()` in `lib/jobs/transitions.ts`.
 *
 * Idempotent (invariant 3): a repeat with the same key (double click, retry after a
 * timeout, a crash after commit) hits a unique index, rolls back, and returns the
 * chat the first attempt made, plus any of its jobs still queued, so a crash between
 * the commit and `after()` doesn't strand them. The key is looked up by `workspaceId` too,
 * so a key can never return another workspace's chat.
 */
export async function createChatWithPhoto(caller: Caller, input: NewChat): Promise<NewChatResult> {
  const { userId, workspaceId } = caller;
  const { photo, prompt, variations, idempotencyKey, limit } = input;
  if (!Number.isInteger(variations) || variations < 1 || variations > 4) throw new Error("variations must be 1 to 4");
  try {
    const saved = await prisma.$transaction(async (tx) => {
      if (!(await ensureCaller(tx, caller))) throw new AccountDeleted();

      const chat = await tx.chat.create({ data: { workspaceId, userId, title: chatTitle(prompt) }, select: { id: true } });
      const asset = await tx.asset.create({
        data: {
          chatId: chat.id,
          workspaceId,
          userId,
          kind: "upload",
          publicId: photo.publicId,
          cloudinaryAssetId: photo.cloudinaryAssetId,
          width: photo.width,
          height: photo.height,
          bytes: photo.bytes,
          format: photo.format,
        },
        select: { id: true },
      });
      const message = await tx.message.create({
        data: { chatId: chat.id, workspaceId, userId, action: "generate", text: prompt.trim(), photoAssetId: asset.id, idempotencyKey },
        select: { id: true },
      });

      // The month the jobs are charged to. `charge()` creates its row first (the jobs' foreign key).
      const month = monthOf(new Date());
      const cost = variations * GENERATE_COST_PER_VARIATION;
      if (!(await charge(tx, workspaceId, month, cost, limit))) throw new OverLimit();
      // Plan 16: the creative brief (no fixed looks). Each ad starts from a different angle,
      // picked from this press's key, so the ads in a round differ and a retry repeats them.
      // Plan 14's insight, when there is one, names the product so the model keeps it exact.
      const insight = photo.insight ?? null;
      const prompts = creativePrompts(prompt, idempotencyKey, variations, insight);
      const jobs = await tx.generation.createManyAndReturn({
        data: Array.from({ length: variations }, (_, i) => ({
          // Plan 08: the exact prompt this job will send, saved before it is sent.
          direction: CREATIVE_KEY,
          prompt: prompts[i],
          chatId: chat.id,
          workspaceId,
          userId,
          messageId: message.id,
          action: "generate" as const,
          sourceAssetId: asset.id,
          cost: GENERATE_COST_PER_VARIATION,
          usageMonth: month,
          // One key per job, derived from the press of Generate: `<key>:1`, `<key>:2`, …
          idempotencyKey: `${idempotencyKey}:${i + 1}`,
        })),
        select: { id: true },
      });
      return { chatId: chat.id, jobIds: jobs.map((job) => job.id) };
    }, TX_LIMITS);
    return { ok: true, repeat: false, ...saved };
  } catch (error) {
    if (error instanceof AccountDeleted) return { ok: false, reason: "account_deleted" };
    if (error instanceof OverLimit) return { ok: false, reason: "over_limit" };
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;

    // A unique index refused the write: either this exact press already saved a chat…
    const earlier = await prisma.message.findUnique({
      where: { workspaceId_idempotencyKey: { workspaceId, idempotencyKey } },
      select: { chatId: true, generations: { where: { status: "queued" }, select: { id: true } } },
    });
    if (earlier) {
      return { ok: true, chatId: earlier.chatId, repeat: true, jobIds: earlier.generations.map((job) => job.id) };
    }
    // …or the photo (`Asset.publicId`) was already sent in another chat.
    return { ok: false, reason: "photo_in_use" };
  }
}
