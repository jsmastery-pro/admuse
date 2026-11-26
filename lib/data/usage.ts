/**
 * This month's generations for one user.
 *
 * Derived from the ledger, not stored as a number: every ad created this UTC
 * calendar month counts unless it failed, because failures are refunded.
 *
 * SAMPLE: counts the in-memory store, with the Free plan's numbers. Later the
 * count comes from the Generation table and the limits from `lib/entitlements.ts`.
 */
import type { Usage } from "./types";
import { pause, sampleChats } from "./sample/store";

const SAMPLE_LIMITS = { limit: 10, maxVariations: 2 };

export async function getUsage(userId: string): Promise<Usage> {
  await pause();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

  let used = 0;
  for (const chat of sampleChats(now, userId)) {
    if (chat.ownerId !== userId) continue;
    for (const message of chat.messages) {
      if (message.role !== "assistant" || message.createdAt < monthStart) continue;
      used += message.ads.filter((ad) => ad.status !== "failed").length;
    }
  }
  return { used, ...SAMPLE_LIMITS };
}
