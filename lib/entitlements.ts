/**
 * What the signed-in user may do, from their plan in Clerk Billing (plan 12).
 *
 * The only code that names Clerk's plan and feature slugs. It turns Clerk's `has()` into
 * numbers and flags; everything else asks for `Entitlements`.
 *
 * - **Which plan:** `has({ plan: "pro" })`. Anything else is Free, including Clerk's
 *   default plan (`free_user`), whose slug we never check.
 * - **Limits:** `PLANS[plan]` in `lib/plans.ts`. Clerk has no field for "200 generations".
 * - **Pro features:** `has({ feature })`, so a feature can move between plans in Clerk
 *   (clerk-billing skill: gate capabilities by feature, tiers by plan).
 *
 * `has()` reads the signed session token: no network call, never older than about 60 s.
 * `npm run check:billing` proves Clerk's plans match `lib/plans.ts`.
 *
 * Pure (no server imports), so `node --test` can check it with a fake `has`.
 * The server reads it through `getEntitlements()` in `lib/auth.ts`.
 */
import { FREE_HISTORY_DAYS, PLANS, type PlanKey } from "./plans";

/** Clerk Billing slugs. Created on the development instance in plan 12, step 1. */
export const CLERK_PRO_PLAN = "pro";
export const CLERK_FEATURES = {
  fourVariations: "four_variations",
  hdDownload: "hd_download",
  fullHistory: "full_history",
} as const;

export type Entitlements = {
  plan: PlanKey;
  /** "Free" or "Pro", for the studio's pill. */
  planName: string;
  /** Generations per UTC calendar month: the limit every charge passes in. */
  generationsPerMonth: number;
  /** Most variations one prompt may ask for. */
  maxVariations: number;
  /** Downloads at full resolution instead of the standard size. */
  hdDownload: boolean;
  /** Every chat, instead of the last `FREE_HISTORY_DAYS`. */
  fullHistory: boolean;
};

/** The subset of Clerk's `has()` we use. */
export type Has = (check: { plan: string } | { feature: string }) => boolean;

export function entitlementsFrom(has: Has): Entitlements {
  const plan: PlanKey = has({ plan: CLERK_PRO_PLAN }) ? "pro" : "free";
  return {
    plan,
    planName: PLANS[plan].name,
    generationsPerMonth: PLANS[plan].generationsPerMonth,
    maxVariations: has({ feature: CLERK_FEATURES.fourVariations }) ? PLANS.pro.maxVariations : PLANS.free.maxVariations,
    hdDownload: has({ feature: CLERK_FEATURES.hdDownload }),
    fullHistory: has({ feature: CLERK_FEATURES.fullHistory }),
  };
}

/**
 * The oldest activity a chat may have and still be listed or opened: `FREE_HISTORY_DAYS`
 * before `now` on Free, no limit (null) with `full_history`. Nothing is ever deleted.
 */
export function historySince(entitlements: Entitlements, now: Date): Date | null {
  if (entitlements.fullHistory) return null;
  return new Date(now.getTime() - FREE_HISTORY_DAYS * 24 * 60 * 60 * 1000);
}
