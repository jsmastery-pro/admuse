/**
 * Downloads (plan 10): where one format of one ad downloads from, with a file name that
 * matches what the studio calls it ("Ad 2 · V3" → `cold-brew-ad-2-v3-4x5.jpg`).
 *
 * The name depends on the whole chat (ads are numbered across it, versions across a
 * family), so it is worked out here, when the user clicks, with the same function the
 * studio uses (`labels.ts`). Scoped by the workspace (invariant 1): another workspace's ad, a missing
 * one, an unfinished one and a malformed id are all null, and the route answers 404.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type { AdFormat } from "./types";
import { JOB_ORDER, MESSAGE_ORDER } from "./chats";
import { downloadTarget } from "./images";
import { downloadName, nameAds } from "./labels";

/**
 * A signed URL that serves the named file, or null (404). `hd` (Pro's `hd_download`,
 * plan 12) picks the full-resolution size; it defaults to the standard size, so a caller
 * that forgets it gives away nothing.
 */
export async function getDownload(workspaceId: string, adId: string, format: AdFormat, hd = false): Promise<string | null> {
  if (!z.uuid().safeParse(adId).success) return null;

  // The ad: a finished job of one of this workspace's messages (a fill has no message: not an ad).
  const ad = await prisma.generation.findFirst({
    where: { id: adId, workspaceId, status: "succeeded", messageId: { not: null } },
    select: {
      chatId: true,
      direction: true,
      result: {
        select: {
          publicId: true,
          headline: true,
          generationsFrom: {
            where: { action: "fill", status: "succeeded" },
            take: 1,
            select: { result: { select: { publicId: true } } },
          },
        },
      },
    },
  });
  if (!ad?.result) return null;

  // Every ad of its chat, in the studio's order, only to name this one.
  const chat = await prisma.chat.findFirst({
    where: { id: ad.chatId, workspaceId },
    select: {
      title: true,
      messages: {
        orderBy: MESSAGE_ORDER,
        select: {
          generations: {
            orderBy: JOB_ORDER,
            select: { id: true, status: true, sourceAsset: { select: { generationId: true } } },
          },
        },
      },
    },
  });
  if (!chat) return null;
  const ads = chat.messages.flatMap((message) =>
    message.generations.map((job) => ({ id: job.id, status: job.status, parentId: job.sourceAsset.generationId })),
  );
  const name = nameAds(ads).nameOf(adId);
  if (!name) return null;

  return downloadTarget(
    {
      adId,
      publicId: ad.result.publicId,
      headline: ad.result.headline,
      direction: ad.direction,
      fillPublicId: ad.result.generationsFrom[0]?.result?.publicId ?? null,
    },
    format,
    downloadName(chat.title, name, format),
    hd,
  );
}
