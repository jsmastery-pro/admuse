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
const FREE_PLAN_PLACEHOLDER = { limit: 10, maxVariations: 2 };

export async function getUsage(userId: string): Promise<Usage> {
  // The month comes from the clock, so this read happens per request, never in a prerender
  // (Cache Components; callers already sit inside Suspense).
  await connection();
  const now = new Date();
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const row = await prisma.usageMonth.findUnique({
    where: { userId_month: { userId, month } },
    select: { used: true },
  });
  return { used: row?.used ?? 0, ...FREE_PLAN_PLACEHOLDER };
}
