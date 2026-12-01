import Link from "next/link";
import { buttonStyles } from "@/components/ui/button";
import type { PlanKey } from "@/lib/plans";
import { ManagePlanButton, UpgradeButton } from "./checkout-button";
import { UpgradeLabel } from "./upgrade-label";
import { viewer } from "./viewer";

const FULL = "w-full";
const note = "mt-3 text-center text-sm text-ink-muted";

/** A label in the button's shape, not a control: there is nothing to press. */
function Label({ children }: { children: React.ReactNode }) {
  return <p className={buttonStyles("secondary", `${FULL} pointer-events-none`, "xl")}>{children}</p>;
}

/**
 * The button at the bottom of a plan card (plan 12: payments are on):
 * - signed out: both plans start with an account, so both lead to sign-up
 *   (Upgrade comes back here afterwards);
 * - Free: Free is "Current plan"; Pro opens Clerk's checkout drawer;
 * - Pro: Pro is "Current plan" with "Manage plan" (Clerk's drawer, to cancel); Free is included.
 * The plan comes from the session's Clerk Billing claims, read on the server per request.
 */
export async function PlanAction({ plan }: { plan: PlanKey }) {
  const who = await viewer();

  if (!who) {
    return plan === "free" ? (
      <Link href="/sign-up" className={buttonStyles("secondary", FULL, "xl")}>
        Get Started
      </Link>
    ) : (
      <Link href={`/sign-up?redirect_url=${encodeURIComponent("/pricing")}`} className={buttonStyles("action", FULL, "xl")}>
        <UpgradeLabel />
      </Link>
    );
  }

  const current = who.entitlements.plan;
  if (plan === current) {
    return (
      <>
        <Label>Current plan</Label>
        {current === "pro" ? <ManagePlanButton /> : <p className={note}>You&apos;re on Free.</p>}
      </>
    );
  }
  if (plan === "free") {
    return (
      <>
        <Label>Included in Pro</Label>
        <p className={note}>Everything on Free, and more.</p>
      </>
    );
  }

  // A Free user looking at Pro.
  const planId = process.env.NEXT_PUBLIC_CLERK_PRO_PLAN_ID;
  if (!planId) {
    // Misconfigured (`npm run check:billing` catches it): say so rather than open nothing.
    return (
      <>
        <Label>Upgrade to Pro</Label>
        <p className={note}>Checkout isn&apos;t available right now.</p>
      </>
    );
  }
  return (
    <>
      <UpgradeButton planId={planId} />
      <p className={note}>Billed monthly. Cancel any time.</p>
    </>
  );
}

/** Same size, no label, while the session is read. */
export function PlanActionSkeleton() {
  return <span aria-hidden className="block h-14 w-full rounded-full bg-sand" />;
}
