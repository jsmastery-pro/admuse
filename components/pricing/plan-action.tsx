import Link from "next/link";
import { buttonStyles } from "@/components/ui/button";
import type { PlanKey } from "@/lib/plans";
import { CreateTeamButton, ManagePlanButton, UpgradeButton } from "./checkout-button";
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
 * - Team (plan 19): see `TeamAction`.
 * The plan comes from the session's Clerk Billing claims, read on the server per request.
 */
export async function PlanAction({ plan }: { plan: PlanKey }) {
  const who = await viewer();
  if (plan === "team" || plan === "free_team") return <TeamAction who={who} />;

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

  const current = who.personal.plan;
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

/**
 * The Team card's button (plan 19). A team, not a person, buys Team, and only its admins can:
 * - signed out: sign up first, then come back here;
 * - in Personal: create a team (it becomes the active workspace and this page reloads);
 * - in a team on Team: "Current plan", and admins can manage it;
 * - in a free team: admins open the checkout for the team; members are told to ask an admin.
 */
async function TeamAction({ who }: { who: Awaited<ReturnType<typeof viewer>> }) {
  if (!who) {
    return (
      <Link href={`/sign-up?redirect_url=${encodeURIComponent("/pricing")}`} className={buttonStyles("secondary", FULL, "xl")}>
        Get Started
      </Link>
    );
  }
  if (!who.team) {
    return (
      <>
        <CreateTeamButton />
        <p className={note}>Or switch to a team you&apos;re in, then upgrade it here.</p>
      </>
    );
  }
  if (who.team.plan === "team") {
    return (
      <>
        <Label>Current plan</Label>
        {who.team.isAdmin ? <ManagePlanButton payer="organization" /> : <p className={note}>Your team is on Team.</p>}
      </>
    );
  }
  if (!who.team.isAdmin) {
    return (
      <>
        <Label>Ask a team admin</Label>
        <p className={note}>Only a team admin can upgrade the team.</p>
      </>
    );
  }
  const planId = process.env.NEXT_PUBLIC_CLERK_TEAM_PLAN_ID;
  if (!planId) {
    return (
      <>
        <Label>Upgrade to Team</Label>
        <p className={note}>Checkout isn&apos;t available right now.</p>
      </>
    );
  }
  return (
    <>
      <UpgradeButton planId={planId} payer="organization" />
      <p className={note}>For the active team. Billed monthly. Cancel any time.</p>
    </>
  );
}

/** Same size, no label, while the session is read. */
export function PlanActionSkeleton() {
  return <span aria-hidden className="block h-14 w-full rounded-full bg-sand" />;
}
