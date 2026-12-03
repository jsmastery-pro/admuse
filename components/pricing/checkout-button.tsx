"use client";

import { useRouter } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import { ArrowRight } from "lucide-react";
import { CheckoutButton, SubscriptionDetailsButton } from "@clerk/nextjs/experimental";
import { buttonStyles } from "@/components/ui/button";
import { focusRing } from "@/components/ui/styles";
import { UpgradeLabel } from "./upgrade-label";

/**
 * "Create a team" (plan 19): Clerk's create-organization modal. The new team becomes the
 * active workspace and the page reloads, so the Team card offers its checkout next.
 */
export function CreateTeamButton() {
  const clerk = useClerk();
  return (
    <button
      type="button"
      className={buttonStyles("secondary", "w-full", "xl")}
      onClick={() => clerk.openCreateOrganization({ afterCreateOrganizationUrl: "/pricing", skipInvitationScreen: false })}
    >
      Create a team
    </button>
  );
}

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

/** Who pays: the person (Pro), or the active team (Team, plan 19; Clerk lets only its admins). */
type Payer = "user" | "organization";

/**
 * "Upgrade to Pro" (or "Upgrade to Team"): opens Clerk's checkout drawer for the plan,
 * monthly (plan 12). Clerk takes the payment; nothing on our side changes until the
 * session says so. Render only for a signed-in user (Clerk's CheckoutButton throws
 * otherwise), and for `organization` only while a team is active.
 */
export function UpgradeButton({
  planId,
  look = "card",
  payer = "user",
}: {
  planId: string;
  look?: "card" | "panel";
  payer?: Payer;
}) {
  const refreshPlan = useRefreshPlan();
  return (
    <CheckoutButton planId={planId} planPeriod="month" for={payer} onSubscriptionComplete={refreshPlan}>
      {look === "card" ? (
        <button type="button" className={buttonStyles("action", "w-full", "xl")}>
          <UpgradeLabel plan={payer === "organization" ? "Team" : "Pro"} />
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
 * "Manage plan": Clerk's subscription drawer, where Pro (or the team's Team) can be cancelled.
 * `link` under the pricing card; `action`, the yellow pill on the profile (plan 13).
 */
export function ManagePlanButton({ look = "link", payer = "user" }: { look?: "link" | "action"; payer?: Payer }) {
  const refreshPlan = useRefreshPlan();
  return (
    <SubscriptionDetailsButton for={payer} onSubscriptionCancel={refreshPlan}>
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
