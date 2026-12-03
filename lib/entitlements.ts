/**
 * What the caller may do in the workspace they are in, from Clerk Billing (plans 12 and 19).
 *
 * The only code that names Clerk's plan and feature slugs. It turns Clerk's `has()` into
 * numbers and flags; everything else asks for `Entitlements`.
 *
 * - **Personal:** `has({ plan: "user:pro" })`, features as `user:<slug>`. Anything else is
 *   Free, including Clerk's default plan (`free_user`), whose slug we never check.
 * - **Team:** `has({ plan: "org:team" })`, features as `org:<slug>`. Anything else is
 *   `free_team` (Clerk's `free_org`): invite only, 0 generations.
 * - **Why every check names its scope:** with a team active, the session token carries the
 *   person's plans and features *and* the team's, and an unscoped `has({ feature })`
 *   matches either (`@clerk/shared` `authorization.mjs`). Unscoped, a Pro user would bring
 *   HD and 4 variations into a team that never paid.
 * - **Limits:** `PLANS[plan]` in `lib/plans.ts`. Clerk has no field for "600 generations".
 *
 * `has()` reads the signed session token: no network call, never older than about 60 s.
 * `npm run check:billing` proves Clerk's plans match `lib/plans.ts`.
 *
 * Pure (no server imports), so `node --test` can check it with a fake `has`.
 * The server reads it through `getEntitlements()` in `lib/auth.ts`.
 */
import { FREE_HISTORY_DAYS, PLANS, type PlanFor, type PlanKey } from "./plans";

/** Clerk Billing slugs: `pro` is a user plan (plan 12), `team` an organization plan (plan 19). */
export const CLERK_PRO_PLAN = "pro";
export const CLERK_TEAM_PLAN = "team";
/** The same three features are on both paid plans. */
export const CLERK_FEATURES = {
  fourVariations: "four_variations",
  hdDownload: "hd_download",
  fullHistory: "full_history",
} as const;

export type Entitlements = {
  plan: PlanKey;
  /** "Free", "Pro", "Free team" or "Team", for the studio's pill. */
  planName: string;
  /** Whose plan: the person's, or the active team's. */
  for: PlanFor;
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

/** `user:` for a person's own plan, `org:` for the active team's (Clerk's scope prefixes). */
const SCOPE: Record<PlanFor, "user" | "org"> = { personal: "user", team: "org" };

export function entitlementsFrom(has: Has, workspace: PlanFor): Entitlements {
  const scope = SCOPE[workspace];
  const feature = (slug: string) => has({ feature: `${scope}:${slug}` });
  const plan: PlanKey =
    workspace === "team"
      ? has({ plan: `org:${CLERK_TEAM_PLAN}` }) ? "team" : "free_team"
      : has({ plan: `user:${CLERK_PRO_PLAN}` }) ? "pro" : "free";
  // The feature, not the plan's name, unlocks 4 variations (a feature can move between plans).
  const [base, paid] = workspace === "team" ? [PLANS.free_team, PLANS.team] : [PLANS.free, PLANS.pro];
  return {
    plan,
    planName: PLANS[plan].name,
    for: workspace,
    generationsPerMonth: PLANS[plan].generationsPerMonth,
    maxVariations: feature(CLERK_FEATURES.fourVariations) ? paid.maxVariations : base.maxVariations,
    hdDownload: feature(CLERK_FEATURES.hdDownload),
    fullHistory: feature(CLERK_FEATURES.fullHistory),
  };
}

/**
 * The oldest activity a chat may have and still be listed or opened: `FREE_HISTORY_DAYS`
 * before `now` without `full_history`, no limit (null) with it. Nothing is ever deleted.
 */
export function historySince(entitlements: Entitlements, now: Date): Date | null {
  if (entitlements.fullHistory) return null;
  return new Date(now.getTime() - FREE_HISTORY_DAYS * 24 * 60 * 60 * 1000);
}
