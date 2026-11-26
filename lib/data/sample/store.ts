/**
 * SAMPLE DATA. An in-memory stand-in for the database, used only by `lib/data/*.ts`.
 * Delete this folder when those functions switch to Prisma (plan 02).
 *
 * One chat per ad state, so every state can be seen:
 *   chat_perfume     2 done, then an edit of ad 1 (done, selected)
 *   chat_sneaker     2 generating
 *   chat_headphones  2 waiting
 *   chat_skincare    1 done, 1 failed
 *   chat_coffee      2 done
 *   chat_other       belongs to another user: must 404 for whoever is signed in
 *   chat_unreachable throws, to show the error state
 *
 * Times are relative to the request, so the screen always reads like the design:
 * three chats from the last few minutes, two from last month.
 */
import type { Ad, AdStatus, AssistantMessage, Chat, Message, UserMessage } from "../types";
import { products, results, sampleFormats } from "./photos";

export const OTHER_USER_ID = "user_other";

/** Asking for this chat id throws, as an unreachable database would. */
export const UNREACHABLE_CHAT_ID = "chat_unreachable";

export type SampleChat = Chat & { ownerId: string; createdAt: string; updatedAt: string };

/** A message before it gets its timestamp: minutes after the chat started. */
type Draft = (Omit<UserMessage, "createdAt"> | Omit<AssistantMessage, "createdAt">) & { minutesIn: number };

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function ad(id: string, status: AdStatus, result?: { id: string; alt: string }): Ad {
  return {
    id,
    status,
    alt: result?.alt ?? "Ad not ready yet",
    formats: status === "succeeded" && result ? sampleFormats(result.id, id) : null,
  };
}

/**
 * Every sample chat, built for the moment `now`, owned by `viewerId`.
 *
 * Clerk ids are real (plan 03), so the sample chats belong to whoever asks;
 * only `chat_other` stays someone else's, to keep "not yours = not found" testable.
 */
export function sampleChats(now: Date, viewerId: string): SampleChat[] {
  const at = (msAgo: number) => new Date(now.getTime() - msAgo).toISOString();

  const chat = (
    id: string,
    ownerId: string,
    title: string,
    startedMsAgo: number,
    selectedAdId: string | null,
    messages: Draft[],
  ): SampleChat => {
    const stamped = messages.map(
      ({ minutesIn, ...message }): Message => ({
        ...message,
        createdAt: at(startedMsAgo - minutesIn * MINUTE),
      }) as Message,
    );
    return {
      id,
      ownerId,
      title,
      selectedAdId,
      messages: stamped,
      createdAt: stamped[0].createdAt,
      updatedAt: stamped[stamped.length - 1].createdAt,
    };
  };

  return [
    chat("chat_headphones", viewerId, "Headphone Ad", 1 * MINUTE, null, [
      {
        id: "msg_h1",
        role: "user",
        minutesIn: 0,
        text: "Matte headphones floating over a soft grey gradient, studio light.",
        photo: products.headphones,
        editOfAdId: null,
      },
      { id: "msg_h2", role: "assistant", minutesIn: 0, ads: [ad("ad_h1", "queued"), ad("ad_h2", "queued")] },
    ]),

    chat("chat_sneaker", viewerId, "Sneaker Launch", 2 * MINUTE, null, [
      {
        id: "msg_s1",
        role: "user",
        minutesIn: 0,
        text: "A launch ad for this sneaker: bold yellow backdrop, hard shadow.",
        photo: products.sneaker,
        editOfAdId: null,
      },
      { id: "msg_s2", role: "assistant", minutesIn: 0, ads: [ad("ad_s1", "running"), ad("ad_s2", "running")] },
    ]),

    chat("chat_perfume", viewerId, "Perfume Campaign", 12 * MINUTE, "ad_p3", [
      {
        id: "msg_p1",
        role: "user",
        minutesIn: 0,
        text: "Create a luxury perfume campaign for our new fragrance.",
        photo: products.perfume,
        editOfAdId: null,
      },
      {
        id: "msg_p2",
        role: "assistant",
        minutesIn: 1,
        ads: [ad("ad_p1", "succeeded", results.perfumeSilk), ad("ad_p2", "succeeded", results.perfumeStone)],
      },
      {
        id: "msg_p3",
        role: "user",
        minutesIn: 2,
        text: "Luxurious, modern, minimal. Softer light and darker fabric behind the bottle.",
        photo: null,
        editOfAdId: "ad_p1",
      },
      { id: "msg_p4", role: "assistant", minutesIn: 3, ads: [ad("ad_p3", "succeeded", results.perfumePetals)] },
    ]),

    chat("chat_skincare", viewerId, "Skincare Product", 32 * DAY, "ad_k1", [
      {
        id: "msg_k1",
        role: "user",
        minutesIn: 0,
        text: "Natural skincare ad: stones, greenery, morning light.",
        photo: products.skincare,
        editOfAdId: null,
      },
      {
        id: "msg_k2",
        role: "assistant",
        minutesIn: 1,
        ads: [ad("ad_k1", "succeeded", results.skincareFlatlay), ad("ad_k2", "failed")],
      },
    ]),

    chat("chat_coffee", viewerId, "Coffee Brand", 35 * DAY, null, [
      {
        id: "msg_c1",
        role: "user",
        minutesIn: 0,
        text: "Warm café scene for a coffee brand, lots of plants.",
        photo: products.coffee,
        editOfAdId: null,
      },
      {
        id: "msg_c2",
        role: "assistant",
        minutesIn: 1,
        ads: [ad("ad_c1", "succeeded", results.coffeeLatte), ad("ad_c2", "succeeded", results.coffeeShare)],
      },
    ]),

    chat("chat_other", OTHER_USER_ID, "Someone else's chat", 5 * MINUTE, null, [
      { id: "msg_o1", role: "user", minutesIn: 0, text: "Not yours.", photo: null, editOfAdId: null },
    ]),
  ];
}

/** Sample reads wait a little, so loading states show as they will with a database. */
export function pause(ms = 250) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
