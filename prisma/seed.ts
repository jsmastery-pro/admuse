/**
 * Development data (plan 05): the studio's sample chats, as real rows.
 *
 *   npx prisma db seed                         → seeds SEED_USER_ID from .env
 *   SEED_USER_ID=user_… npx prisma db seed     → seeds another account
 *
 * One chat per ad state, so every state can be seen:
 *   Perfume Campaign   2 done, then an edit of ad 1 (done, selected)
 *   Sneaker Launch     2 running
 *   Headphone Ad       2 queued
 *   Skincare Product   1 done, 1 failed (refunded), last month
 *   Coffee Brand       2 done, last month
 * plus one chat for `user_other`, which every other account must get a 404 for.
 *
 * Idempotent: row ids are a hash of (account, sample key), and an account that
 * already has its sample chats is skipped. A rerun inserts nothing and deletes
 * nothing. Each account is written in one transaction, so a crash leaves no
 * half-seeded account.
 *
 * Times are relative to the run, like the old sample store, and then stay put.
 * Queued and running jobs stay that way until the sweeper exists (lesson 12).
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { PLACEHOLDER_PREFIX, type PlaceholderName } from "@/lib/data/placeholders";

const OTHER_USER_ID = "user_other";

type Status = "queued" | "running" | "succeeded" | "failed";
type SampleAd = { key: string; status: Status; result?: PlaceholderName };
type SampleTurn = {
  key: string;
  minutesIn: number;
  text: string;
  photo?: PlaceholderName;
  /** The key of the ad this turn edits. */
  editOf?: string;
  ads: SampleAd[];
};
type SampleChat = { key: string; title: string; startedMsAgo: number; selected?: string; turns: SampleTurn[] };

/** The rows one prompt writes: its photo, the message, its jobs and their result images. */
type Turn = {
  uploads: Prisma.AssetCreateManyInput[];
  message: Prisma.MessageCreateManyInput;
  generations: Prisma.GenerationCreateManyInput[];
  results: Prisma.AssetCreateManyInput[];
};

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const SAMPLE: SampleChat[] = [
  {
    key: "headphones",
    title: "Headphone Ad",
    startedMsAgo: 1 * MINUTE,
    turns: [
      {
        key: "h1",
        minutesIn: 0,
        text: "Matte headphones floating over a soft grey gradient, studio light.",
        photo: "headphones",
        ads: [
          { key: "h1", status: "queued" },
          { key: "h2", status: "queued" },
        ],
      },
    ],
  },
  {
    key: "sneaker",
    title: "Sneaker Launch",
    startedMsAgo: 2 * MINUTE,
    turns: [
      {
        key: "s1",
        minutesIn: 0,
        text: "A launch ad for this sneaker: bold yellow backdrop, hard shadow.",
        photo: "sneaker",
        ads: [
          { key: "s1", status: "running" },
          { key: "s2", status: "running" },
        ],
      },
    ],
  },
  {
    key: "perfume",
    title: "Perfume Campaign",
    startedMsAgo: 12 * MINUTE,
    selected: "p3",
    turns: [
      {
        key: "p1",
        minutesIn: 0,
        text: "Create a luxury perfume campaign for our new fragrance.",
        photo: "perfume",
        ads: [
          { key: "p1", status: "succeeded", result: "perfume-silk" },
          { key: "p2", status: "succeeded", result: "perfume-stone" },
        ],
      },
      {
        key: "p3",
        minutesIn: 2,
        text: "Luxurious, modern, minimal. Softer light and darker fabric behind the bottle.",
        editOf: "p1",
        ads: [{ key: "p3", status: "succeeded", result: "perfume-petals" }],
      },
    ],
  },
  {
    key: "skincare",
    title: "Skincare Product",
    startedMsAgo: 32 * DAY,
    selected: "k1",
    turns: [
      {
        key: "k1",
        minutesIn: 0,
        text: "Natural skincare ad: stones, greenery, morning light.",
        photo: "skincare",
        ads: [
          { key: "k1", status: "succeeded", result: "skincare-flatlay" },
          { key: "k2", status: "failed" },
        ],
      },
    ],
  },
  {
    key: "coffee",
    title: "Coffee Brand",
    startedMsAgo: 35 * DAY,
    turns: [
      {
        key: "c1",
        minutesIn: 0,
        text: "Warm café scene for a coffee brand, lots of plants.",
        photo: "coffee",
        ads: [
          { key: "c1", status: "succeeded", result: "coffee-latte" },
          { key: "c2", status: "succeeded", result: "coffee-share" },
        ],
      },
    ],
  },
];

const OTHER: SampleChat[] = [
  {
    key: "other",
    title: "Someone else's chat",
    startedMsAgo: 5 * MINUTE,
    turns: [{ key: "o1", minutesIn: 0, text: "Not yours.", ads: [] }],
  },
];

/** A stable uuid for (account, key): the same inputs always give the same id. */
function seedId(userId: string, key: string) {
  const hex = createHash("sha256").update(`admuse-seed:${userId}:${key}`).digest("hex");
  // uuid layout, version 8 ("custom"), RFC 9562 variant.
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** First day of the UTC month, as Postgres `date` wants it. */
function monthOf(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

/** Every row for one account, built in memory first. */
function build(userId: string, chats: SampleChat[], now: Date) {
  const id = (key: string) => seedId(userId, key);
  const account = createHash("sha256").update(userId).digest("hex").slice(0, 10);
  const publicId = (name: string) => `${PLACEHOLDER_PREFIX}${account}/${name}`;

  const rows = {
    chats: [] as (Prisma.ChatCreateManyInput & { id: string })[],
    /** In the order they happened: an edit's source image must exist before the edit (a foreign key). */
    turns: [] as Turn[],
    selections: [] as { chatId: string; assetId: string }[],
    usage: new Map<number, number>(),
  };

  for (const chat of chats) {
    const chatId = id(`chat:${chat.key}`);
    const start = now.getTime() - chat.startedMsAgo;
    const at = (minutesIn: number, ms = 0) => new Date(start + minutesIn * MINUTE + ms);
    const last = chat.turns[chat.turns.length - 1];

    rows.chats.push({ id: chatId, workspaceId: userId, userId, title: chat.title, createdAt: at(0), updatedAt: at(last.minutesIn) });

    for (const turn of chat.turns) {
      const messageId = id(`message:${turn.key}`);
      const messageKey = id(`key:${turn.key}`);
      const sentAt = at(turn.minutesIn);
      const photoAssetId = turn.photo ? id(`upload:${turn.key}`) : null;
      const sourceAssetId = turn.editOf ? id(`result:${turn.editOf}`) : null;
      const rowsOfTurn: Turn = {
        uploads: [],
        message: {
          id: messageId,
          chatId,
          workspaceId: userId,
          userId,
          action: turn.editOf ? "edit" : "generate",
          text: turn.text,
          photoAssetId,
          sourceAssetId,
          idempotencyKey: messageKey,
          createdAt: sentAt,
        },
        generations: [],
        results: [],
      };
      rows.turns.push(rowsOfTurn);

      if (turn.photo && photoAssetId) {
        rowsOfTurn.uploads.push({
          id: photoAssetId,
          chatId,
          workspaceId: userId,
          userId,
          kind: "upload",
          publicId: publicId(turn.photo),
          cloudinaryAssetId: `sample-${account}-${turn.photo}`,
          width: 1200,
          height: 1500,
          bytes: 350_000,
          format: "jpg",
          createdAt: sentAt,
        });
      }

      turn.ads.forEach((ad, n) => {
        const generationId = id(`generation:${ad.key}`);
        const createdAt = at(turn.minutesIn, n + 1);
        const done = ad.status === "succeeded" || ad.status === "failed";
        const usageMonth = monthOf(createdAt);
        const source = sourceAssetId ?? photoAssetId;
        if (!source) throw new Error(`Sample ad ${ad.key} has no source image.`);

        rowsOfTurn.generations.push({
          id: generationId,
          chatId,
          workspaceId: userId,
          userId,
          messageId,
          action: turn.editOf ? "edit" : "generate",
          sourceAssetId: source,
          status: ad.status,
          cost: 1,
          usageMonth,
          idempotencyKey: `${messageKey}:${n + 1}`,
          error: ad.status === "failed" ? "Sample: the image could not be generated." : null,
          createdAt,
          startedAt: ad.status === "queued" ? null : createdAt,
          finishedAt: done ? at(turn.minutesIn + 1) : null,
        });

        // Failed jobs are refunded, so the counter holds only the rest (the audit's invariant).
        if (ad.status !== "failed") {
          rows.usage.set(usageMonth.getTime(), (rows.usage.get(usageMonth.getTime()) ?? 0) + 1);
        }

        if (ad.status === "succeeded") {
          if (!ad.result) throw new Error(`Sample ad ${ad.key} succeeded without a result image.`);
          rowsOfTurn.results.push({
            id: id(`result:${ad.key}`),
            chatId,
            workspaceId: userId,
            userId,
            kind: "result",
            parentId: source,
            generationId,
            publicId: publicId(ad.result),
            cloudinaryAssetId: `sample-${account}-${ad.result}`,
            width: 1024,
            height: 1024,
            bytes: 1_200_000,
            format: "png",
            createdAt: at(turn.minutesIn + 1),
          });
        }
      });
    }

    if (chat.selected) rows.selections.push({ chatId, assetId: id(`result:${chat.selected}`) });
  }

  return rows;
}

async function seedAccount(userId: string, chats: SampleChat[], now: Date) {
  const rows = build(userId, chats, now);

  const already = await prisma.chat.count({ where: { workspaceId: userId, id: { in: rows.chats.map((c) => c.id) } } });
  if (already > 0) {
    console.log(`${userId}: already seeded, nothing to do.`);
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      await tx.user.upsert({ where: { id: userId }, create: { id: userId }, update: {} });
      // Plan 19: sample chats are Personal; a Personal workspace's id is the user's id.
      await tx.workspace.upsert({ where: { id: userId }, create: { id: userId, kind: "personal" }, update: {} });
      await tx.chat.createMany({ data: rows.chats });

      // One counter row per month the jobs are charged to (the foreign key needs it, even for a
      // month whose only job failed). Add to it rather than overwrite, so real usage stays counted.
      const generations = rows.turns.flatMap((t) => t.generations);
      const months = new Set(generations.map((g) => (g.usageMonth as Date).getTime()));
      for (const month of months) {
        const used = rows.usage.get(month) ?? 0;
        await tx.usageMonth.upsert({
          where: { workspaceId_month: { workspaceId: userId, month: new Date(month) } },
          create: { workspaceId: userId, month: new Date(month), used },
          update: { used: { increment: used } },
        });
      }

      for (const turn of rows.turns) {
        await tx.asset.createMany({ data: turn.uploads });
        await tx.message.create({ data: turn.message });
        await tx.generation.createMany({ data: turn.generations });
        await tx.asset.createMany({ data: turn.results });
      }
      for (const { chatId, assetId } of rows.selections) {
        await tx.chat.update({ where: { id: chatId }, data: { selectedAssetId: assetId } });
      }
    },
    { timeout: 30_000 },
  );

  console.log(
    `${userId}: ${rows.chats.length} chats, ${rows.turns.length} messages, ` +
      `${rows.turns.reduce((n, t) => n + t.uploads.length + t.results.length, 0)} assets, ` +
      `${rows.turns.reduce((n, t) => n + t.generations.length, 0)} generations.`,
  );
}

async function main() {
  const userId = process.env.SEED_USER_ID?.trim();
  if (!userId || !/^user_[A-Za-z0-9]+$/.test(userId)) {
    throw new Error("Set SEED_USER_ID in .env to your Clerk user id (user_…), then run `npx prisma db seed`.");
  }
  if (userId === OTHER_USER_ID) throw new Error(`${OTHER_USER_ID} is reserved for the 404 check.`);

  const now = new Date();
  await seedAccount(userId, SAMPLE, now);
  await seedAccount(OTHER_USER_ID, OTHER, now);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
