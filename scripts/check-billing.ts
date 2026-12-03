/**
 * npm run check:billing (plan 12): prove Clerk Billing and `lib/plans.ts` agree.
 *
 * Clerk decides which plan a user is on; `lib/plans.ts` says what each plan means and
 * prints the price on /pricing. That is two places, so this script is the check that
 * keeps them one truth: it reads Clerk's user and organization plans (plan 19) with the
 * Backend API and fails if a price, the features or a checkout plan id drift.
 *
 * Read-only. Uses `fetch` with its own timeout (invariant 10) and zod on the answer
 * (invariant 9). Free.
 */
import "dotenv/config";
import { z } from "zod";
import { CLERK_FEATURES, CLERK_PRO_PLAN, CLERK_TEAM_PLAN } from "@/lib/entitlements";
import { PLANS } from "@/lib/plans";

const Plan = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  is_default: z.boolean(),
  is_recurring: z.boolean(),
  fee: z.object({ amount: z.number(), currency: z.string() }),
  features: z.array(z.object({ slug: z.string() })),
});
const PlanList = z.object({ data: z.array(Plan) });

let failures = 0;
function report(ok: boolean, label: string, detail: string) {
  if (!ok) failures++;
  console.log(`${ok ? "✅" : "❌"} ${label} — ${detail}`);
}

async function plansFor(payer: "user" | "org") {
  const key = process.env.CLERK_SECRET_KEY;
  if (!key) throw new Error("CLERK_SECRET_KEY is missing from .env");
  const response = await fetch(`https://api.clerk.com/v1/billing/plans?payer_type=${payer}&limit=100`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json();
  if (!response.ok) {
    report(false, `Billing is on for ${payer}s`, `Clerk answered ${response.status}: ${JSON.stringify(body).slice(0, 200)}`);
    return null;
  }
  report(true, `Billing is on for ${payer}s`, `Clerk lists ${payer} plans`);
  return PlanList.parse(body).data;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

async function main() {
  await checkUserPlans();
  await checkTeamPlans();
}

async function checkUserPlans() {
  const plans = await plansFor("user");
  if (!plans) return;

  const pro = plans.find((plan) => plan.slug === CLERK_PRO_PLAN);
  report(Boolean(pro), `A "${CLERK_PRO_PLAN}" user plan exists`, pro ? pro.id : `slugs: ${plans.map((p) => p.slug).join(", ")}`);
  if (pro) {
    const cents = PLANS.pro.priceUsd * 100;
    report(
      pro.fee.amount === cents && pro.fee.currency.toLowerCase() === "usd" && pro.is_recurring,
      "Pro's price matches lib/plans.ts",
      `Clerk ${pro.fee.amount} ${pro.fee.currency} recurring=${pro.is_recurring}; lib/plans.ts ${cents} usd monthly`,
    );
    const features = pro.features.map((f) => f.slug);
    report(sameSet(features, Object.values(CLERK_FEATURES)), "Pro has exactly the Pro features", features.join(", ") || "none");

    const envId = process.env.NEXT_PUBLIC_CLERK_PRO_PLAN_ID;
    report(envId === pro.id, "NEXT_PUBLIC_CLERK_PRO_PLAN_ID is the pro plan", `env ${envId ?? "(missing)"}, Clerk ${pro.id}`);
  }

  const free = plans.find((plan) => plan.is_default);
  report(Boolean(free) && free!.fee.amount === 0, "The default plan is free", free ? `${free.slug}, ${free.fee.amount}` : "no default plan");
  if (free) {
    const leaked = free.features.map((f) => f.slug).filter((slug) => (Object.values(CLERK_FEATURES) as string[]).includes(slug));
    report(leaked.length === 0, "The default plan has no Pro features", leaked.join(", ") || "none");
  }
}

/** Plan 19: the Team organization plan, and the free one every new team starts on. */
async function checkTeamPlans() {
  const plans = await plansFor("org");
  if (!plans) return;

  const team = plans.find((plan) => plan.slug === CLERK_TEAM_PLAN);
  report(Boolean(team), `A "${CLERK_TEAM_PLAN}" organization plan exists`, team ? team.id : `slugs: ${plans.map((p) => p.slug).join(", ")}`);
  if (team) {
    const cents = PLANS.team.priceUsd * 100;
    report(
      team.fee.amount === cents && team.fee.currency.toLowerCase() === "usd" && team.is_recurring,
      "Team's price matches lib/plans.ts",
      `Clerk ${team.fee.amount} ${team.fee.currency} recurring=${team.is_recurring}; lib/plans.ts ${cents} usd monthly`,
    );
    const features = team.features.map((f) => f.slug);
    report(sameSet(features, Object.values(CLERK_FEATURES)), "Team has exactly the paid features", features.join(", ") || "none");

    const envId = process.env.NEXT_PUBLIC_CLERK_TEAM_PLAN_ID;
    report(envId === team.id, "NEXT_PUBLIC_CLERK_TEAM_PLAN_ID is the team plan", `env ${envId ?? "(missing)"}, Clerk ${team.id}`);
  }

  const free = plans.find((plan) => plan.is_default);
  report(Boolean(free) && free!.fee.amount === 0, "A new team starts free", free ? `${free.slug}, ${free.fee.amount}` : "no default plan");
  if (free) {
    const leaked = free.features.map((f) => f.slug).filter((slug) => (Object.values(CLERK_FEATURES) as string[]).includes(slug));
    report(leaked.length === 0, "The free team plan has no paid features", leaked.join(", ") || "none");
  }
}

main()
  .catch((error) => {
    failures++;
    console.error("❌ check:billing crashed —", error);
  })
  .finally(() => {
    console.log(failures === 0 ? "\ncheck:billing ok" : `\ncheck:billing: ${failures} failed`);
    process.exitCode = failures === 0 ? 0 : 1;
  });
