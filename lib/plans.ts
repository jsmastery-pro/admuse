/**
 * The plan catalogue, in one place (plan 11): what each plan costs and allows.
 *
 * Everything that shows or enforces a plan reads this: the pricing page, the usage
 * pill and Generate's variation cap (`lib/data/usage.ts`), and later
 * `lib/entitlements.ts`, which will turn Clerk Billing's `has()` into these numbers.
 * Clerk will own *which* plan a user is on; this file owns what each plan means,
 * because Clerk has no field for "200 generations a month".
 *
 * The pricing bullets are built from the numbers (`planLines`), never written as
 * sentences, so the page can't say 10 while the studio enforces something else.
 *
 * Keys: `free` and `pro` are a person's plans (Clerk user plans `free_user` and `pro`);
 * `free_team` and `team` are a team's (Clerk organization plans `free_org` and `team`,
 * plan 19). `free_team` is never sold or shown as a card: it is a team before it buys.
 * No imports, so the server, the browser and `node --test` all load it.
 */

export type PlanKey = "free" | "pro" | "free_team" | "team";

/** Whose plan it is: a person's Personal workspace, or a team (a Clerk organization). */
export type PlanFor = "personal" | "team";

export type Plan = {
  name: string;
  /** Who can buy it. */
  for: PlanFor;
  /** Most members a workspace on this plan can have (1 for a person). Clerk enforces it at invite time. */
  members: number;
  /** Monthly price in whole US dollars (Clerk Billing is USD only). */
  priceUsd: number;
  /** The sentence under the price. */
  blurb: string;
  /** Generations per UTC calendar month. */
  generationsPerMonth: number;
  /** Most variations one prompt may ask for (Clerk feature `four_variations` on Pro). */
  maxVariations: number;
  /** Clerk feature `hd_download`. */
  hdDownload: boolean;
  /** Clerk feature `full_history`. */
  fullHistory: boolean;
};

export const PLANS = {
  free: {
    name: "Free",
    for: "personal",
    members: 1,
    priceUsd: 0,
    blurb: "Try AdMuse and create stunning ads.",
    generationsPerMonth: 10,
    maxVariations: 2,
    hdDownload: false,
    fullHistory: false,
  },
  pro: {
    name: "Pro",
    for: "personal",
    members: 1,
    priceUsd: 19,
    blurb: "Unlock the full power of AdMuse for creators and businesses.",
    generationsPerMonth: 200,
    maxVariations: 4,
    hdDownload: true,
    fullHistory: true,
  },
  /** A team before it buys Team: members can be invited, but nothing can be generated (plan 19). */
  free_team: {
    name: "Free team",
    for: "team",
    members: 5,
    priceUsd: 0,
    blurb: "Invite your team. Generating needs the Team plan.",
    generationsPerMonth: 0,
    maxVariations: 2,
    hdDownload: false,
    fullHistory: false,
  },
  team: {
    name: "Team",
    for: "team",
    members: 5,
    priceUsd: 49,
    blurb: "One shared studio for your whole team.",
    generationsPerMonth: 600,
    maxVariations: 4,
    hdDownload: true,
    fullHistory: true,
  },
} as const satisfies Record<PlanKey, Plan>;

/** The cards on /pricing, in order. `free_team` is not for sale. */
export const PRICED_PLANS = ["free", "pro", "team"] as const satisfies readonly PlanKey[];

/** Free lists chats active in this many days; Pro lists every chat. Nothing is deleted (plan 12). */
export const FREE_HISTORY_DAYS = 30;

/** One bullet: an optional bold part (a number), then the rest. */
export type PlanLine = { strong?: string; rest: string };

const count = (n: number) => n.toLocaleString("en-US");

/** What every plan can do. Listed on the base plan's card only; Pro lists what it adds. */
const EVERY_PLAN: PlanLine[] = [{ rest: "Edit, background and remove" }, { rest: "Downloads in 1:1, 4:5 and 16:9" }];

/** The bullets for a plan's card, derived from its numbers and flags. */
export function planLines(key: PlanKey, plan: Plan = PLANS[key]): PlanLine[] {
  const shared = plan.for === "team";
  return [
    { strong: count(plan.generationsPerMonth), rest: ` generations / month${shared ? ", shared" : ""}` },
    ...(shared ? [{ strong: count(plan.members), rest: " team members" }] : []),
    { strong: count(plan.maxVariations), rest: " variations per prompt" },
    ...(key === "free" ? EVERY_PLAN : []),
    ...(plan.hdDownload ? [{ rest: "HD downloads" }] : []),
    { rest: plan.fullHistory ? "Full chat history" : `Chats from the last ${FREE_HISTORY_DAYS} days` },
  ];
}
