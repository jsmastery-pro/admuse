/**
 * This month's generations for one user.
 *
 * Read from the counter row `UsageMonth(userId, month)` for the current UTC calendar
 * month, 0 when there is none. It is the same number the charge will check with its
 * conditional increment (invariant 2); `npm run audit:credits` (lesson 12) proves it
 * equals the ledger. Rejected: summing Generation costs on every page load.
 */
import { connection } from "next/server";
import { PLANS } from "@/lib/plans";
import { prisma } from "@/lib/prisma";
import type { Usage } from "./types";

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
  // Everyone is on Free until Clerk Billing: `lib/entitlements.ts` will pick the plan.
  const plan = PLANS.free;
  return { used: row?.used ?? 0, limit: plan.generationsPerMonth, maxVariations: plan.maxVariations };
}
