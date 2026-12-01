"use client";

import { useRouter } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import { CheckoutButton, SubscriptionDetailsButton } from "@clerk/nextjs/experimental";
import { buttonStyles } from "@/components/ui/button";
import { focusRing } from "@/components/ui/styles";
import { UpgradeLabel } from "./upgrade-label";

/**
 * After a plan change the session token still carries the old plan. Reload it, then
 * re-render the server parts, so the next server read (`has()`) sees the new plan
 * (clerk-billing skill: "has() returns false after checkout → session.reload()").
 */
function useRefreshPlan() {
  const clerk = useClerk();
  const router = useRouter();
  return async () => {
    await clerk.session?.reload();
    router.refresh();
  };
}

/**
 * "Upgrade to Pro": opens Clerk's checkout drawer for the `pro` plan, monthly (plan 12).
 * Clerk takes the payment; nothing on our side changes until the session says Pro.
 * Render only for a signed-in user (Clerk's CheckoutButton throws otherwise).
 */
export function UpgradeButton({ planId }: { planId: string }) {
  const refreshPlan = useRefreshPlan();
  return (
    <CheckoutButton planId={planId} planPeriod="month" for="user" onSubscriptionComplete={refreshPlan}>
      <button type="button" className={buttonStyles("action", "w-full", "xl")}>
        <UpgradeLabel />
      </button>
    </CheckoutButton>
  );
}

/** "Manage plan": Clerk's subscription drawer, where Pro can be cancelled. */
export function ManagePlanButton() {
  const refreshPlan = useRefreshPlan();
  return (
    <SubscriptionDetailsButton for="user" onSubscriptionCancel={refreshPlan}>
      <button type="button" className={`mt-3 w-full rounded-full text-center text-sm font-medium text-ink underline ${focusRing}`}>
        Manage plan
      </button>
    </SubscriptionDetailsButton>
  );
}
