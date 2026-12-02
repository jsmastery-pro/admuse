"use client";

import { useRouter } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import { ArrowRight } from "lucide-react";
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
export function UpgradeButton({ planId, look = "card" }: { planId: string; look?: "card" | "panel" }) {
  const refreshPlan = useRefreshPlan();
  return (
    <CheckoutButton planId={planId} planPeriod="month" for="user" onSubscriptionComplete={refreshPlan}>
      {look === "card" ? (
        <button type="button" className={buttonStyles("action", "w-full", "xl")}>
          <UpgradeLabel />
        </button>
      ) : (
        // The profile's plan panel (plan 13): the same yellow pill as Manage Plan.
        <button type="button" className={buttonStyles("action", undefined, "lg")}>
          Upgrade to Pro
          <ArrowRight aria-hidden className="size-5" strokeWidth={2} />
        </button>
      )}
    </CheckoutButton>
  );
}

/**
 * "Manage plan": Clerk's subscription drawer, where Pro can be cancelled.
 * `link` under the pricing card; `action`, the yellow pill on the profile (plan 13).
 */
export function ManagePlanButton({ look = "link" }: { look?: "link" | "action" }) {
  const refreshPlan = useRefreshPlan();
  return (
    <SubscriptionDetailsButton for="user" onSubscriptionCancel={refreshPlan}>
      {look === "link" ? (
        <button type="button" className={`mt-3 w-full rounded-full text-center text-sm font-medium text-ink underline ${focusRing}`}>
          Manage plan
        </button>
      ) : (
        <button type="button" className={buttonStyles("action", undefined, "lg")}>
          Manage Plan
          <ArrowRight aria-hidden className="size-5" strokeWidth={2} />
        </button>
      )}
    </SubscriptionDetailsButton>
  );
}
