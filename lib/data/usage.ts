/**
 * This month's generations for one workspace: the counter row `UsageMonth(workspaceId, month)`
 * for the current UTC calendar month, and the charge that moves it (plan 12). In a team,
 * every member's press takes from the same row (plan 19).
 *
 * Principle: the database is the referee. A charge is one conditional UPDATE inside the
 * transaction that saves the jobs it pays for (invariant 2): never a read, then a write.
 * `npm run audit:credits` (lesson 12) proves `used` equals the ledger.
 * Rejected: summing Generation costs on every page load.
 */
import { connection } from "next/server";
import type { Entitlements } from "@/lib/entitlements";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { Usage } from "./types";

/** The first day of `date`'s UTC calendar month: the key of a `UsageMonth` row. */
export function monthOf(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

/**
 * Take `cost` generations from `workspaceId`'s count for `month`, only if it stays within
 * `limit`. Call it inside the transaction that creates the jobs; false means it doesn't
 * fit, and the caller throws so the whole transaction rolls back.
 *
 * One statement: `UPDATE "UsageMonth" SET used = used + cost WHERE … AND used <= limit - cost`.
 * Two presses at once both try to update the same row; Postgres makes the second wait for
 * the first to commit, then checks the condition again against the new `used`. So five
 * presses at once, by one person or by five teammates, can never take more than the limit
 * allows (proved by `check:credits`).
 */
export async function charge(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  month: Date,
  cost: number,
  limit: number,
): Promise<boolean> {
  // The row the jobs' foreign key points at. INSERT … ON CONFLICT DO NOTHING: two first
  // charges of a month can't collide.
  await tx.usageMonth.createMany({ data: [{ workspaceId, month }], skipDuplicates: true });
  const { count } = await tx.usageMonth.updateMany({
    where: { workspaceId, month, used: { lte: limit - cost } },
    data: { used: { increment: cost } },
  });
  return count === 1;
}

/** This month's count, read only. For display and a cheap early "won't fit"; never the guard. */
export async function usedThisMonth(workspaceId: string): Promise<number> {
  const row = await prisma.usageMonth.findUnique({
    where: { workspaceId_month: { workspaceId, month: monthOf(new Date()) } },
    select: { used: true },
  });
  return row?.used ?? 0;
}

/** What the studio shows: the plan, and this month's generations against its limit. */
export async function getUsage(workspaceId: string, entitlements: Entitlements): Promise<Usage> {
  // The month comes from the clock, so this read happens per request, never in a prerender
  // (Cache Components; callers already sit inside Suspense).
  await connection();
  return {
    plan: entitlements.plan,
    planName: entitlements.planName,
    for: entitlements.for,
    used: await usedThisMonth(workspaceId),
    limit: entitlements.generationsPerMonth,
    maxVariations: entitlements.maxVariations,
  };
}
