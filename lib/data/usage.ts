/**
 * This month's generations for one user.
 *
 * Read from the counter row `UsageMonth(userId, month)` for the current UTC calendar
 * month, 0 when there is none. It is the same number the charge will check with its
 * conditional increment (invariant 2); `npm run audit:credits` (lesson 12) proves it
 * equals the ledger. Rejected: summing Generation costs on every page load.
 */
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Usage } from "./types";

/** PLACEHOLDER: the Free plan's numbers, until `lib/entitlements.ts` reads Clerk Billing. */
export const FREE_PLAN_PLACEHOLDER = { limit: 10, maxVariations: 2 };

/** The first day of `date`'s UTC calendar month: the key of a `UsageMonth` row. */
export function monthOf(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export async function getUsage(userId: string): Promise<Usage> {
  // The month comes from the clock, so this read happens per request, never in a prerender
  // (Cache Components; callers already sit inside Suspense).
  await connection();
  const month = monthOf(new Date());

  const row = await prisma.usageMonth.findUnique({
    where: { userId_month: { userId, month } },
    select: { used: true },
  });
  return { used: row?.used ?? 0, ...FREE_PLAN_PLACEHOLDER };
}
