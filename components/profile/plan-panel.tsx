import { connection } from "next/server";
import { CalendarDays, Zap } from "lucide-react";
import { Tag } from "@/components/ui/tag";
import { ManagePlanButton, UpgradeButton } from "@/components/pricing/checkout-button";
import { getPersonalEntitlements, requireUserId } from "@/lib/auth";
import { readProSubscription } from "@/lib/clerk/profile";
import { formatDay, planDate } from "@/lib/plan-dates";
import { divider, panel } from "./panel";

/**
 * Plan, its date and the yellow button (plan 13). The person's own plan, whichever team is
 * active (plan 19). The plan is the session's Clerk
 * Billing claim; Pro's billing date is a Backend API read (8 s timeout); Free's date is
 * the next UTC month, when the limit resets.
 */
export async function PlanPanel() {
  const userId = await requireUserId();
  const entitlements = await getPersonalEntitlements();
  const subscription = entitlements.plan === "pro" ? await readProSubscription(userId) : null;
  // The clock decides Free's reset date: read it per request (Cache Components).
  await connection();
  // The person's own plan: Free or Pro (a team's plan lives in the team's settings, plan 19).
  const date = planDate(entitlements.plan === "pro" ? "pro" : "free", subscription, new Date());
  const planId = process.env.NEXT_PUBLIC_CLERK_PRO_PLAN_ID;

  return (
    <section aria-label="Your plan" className={`${panel} grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] md:items-center`}>
      <div className="flex flex-col items-start gap-3 p-5 md:px-8">
        <Tag tone="mint" size="lg" icon={Zap}>
          {entitlements.planName}
        </Tag>
        <p className="text-md">Your current plan</p>
      </div>

      <div className={`flex items-center gap-5 p-5 md:my-5 md:px-8 md:py-0 ${divider}`}>
        <CalendarDays aria-hidden className="size-9 shrink-0" strokeWidth={1.5} />
        <div>
          <p className="text-sm">{date?.label ?? "Next billing date"}</p>
          <p className="font-display text-h2 font-bold">{date ? formatDay(date.date) : "Unavailable"}</p>
        </div>
      </div>

      <div className="border-t border-line p-5 md:col-span-2 md:pt-0 md:border-t-0 lg:col-span-1 lg:pt-5 lg:pr-6 lg:pl-0">
        {entitlements.plan === "pro" ? (
          <ManagePlanButton look="action" />
        ) : (
          planId && <UpgradeButton planId={planId} look="panel" />
        )}
      </div>
    </section>
  );
}

export function PanelSkeleton({ className = "h-32" }: { className?: string }) {
  return <span aria-hidden className={`block w-full rounded-panel bg-sand ${className}`} />;
}
