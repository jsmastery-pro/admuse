import { Suspense } from "react";
import type { Metadata } from "next";
import { InlineError } from "@/components/studio/inline-error";
import { HistoryPanel } from "@/components/profile/history-panel";
import { statHeading } from "@/components/profile/panel";
import { PanelSkeleton, PlanPanel } from "@/components/profile/plan-panel";
import { ProfileFrame } from "@/components/profile/profile-frame";
import { UsagePanel } from "@/components/profile/usage-panel";

export const metadata: Metadata = { title: "Plan & Billing · AdMuse" };

/**
 * `/profile/billing` (plan 13): the plan panel, this month's usage and the monthly
 * history. Payments and invoices live in Clerk's Manage Plan drawer.
 */
export default function BillingPage() {
  return (
    <ProfileFrame active="billing">
      <div>
        <h1 className="font-display text-h1 font-bold tracking-display md:text-display">Plan & Billing</h1>
        <p className="mt-2 text-lg">Your plan, this month&apos;s generations and past months</p>
      </div>

      <InlineError message="Couldn't load your plan.">
        <Suspense fallback={<PanelSkeleton />}>
          <PlanPanel />
        </Suspense>
      </InlineError>

      <InlineError message="Couldn't load your usage.">
        <Suspense fallback={<PanelSkeleton />}>
          <UsagePanel />
        </Suspense>
      </InlineError>

      <h2 className={`mt-2 ${statHeading}`}>History</h2>
      <InlineError message="Couldn't load your history.">
        <Suspense fallback={<PanelSkeleton className="h-48" />}>
          <HistoryPanel />
        </Suspense>
      </InlineError>
    </ProfileFrame>
  );
}
