import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import type { PlanKey } from "@/lib/plans";
import { viewerId } from "./viewer";

const FULL = "w-full";
const note = "mt-3 text-center text-sm text-ink-muted";

/** "Upgrade to Pro" with the arrow at the right edge and the label centred, as drawn. */
function UpgradeLabel() {
  return (
    <>
      <span aria-hidden className="size-6 shrink-0" />
      <span className="flex-1 text-center">Upgrade to Pro</span>
      <ArrowRight aria-hidden className="size-6 shrink-0" strokeWidth={2} />
    </>
  );
}

/**
 * The button at the bottom of a plan card. Payments aren't connected yet (plan 11),
 * so it says only what is true:
 * - signed out: both plans start with an account, so both lead to sign-up
 *   (Upgrade comes back here afterwards);
 * - signed in: everyone is on Free until Clerk Billing, and Pro can't be bought yet.
 */
export async function PlanAction({ plan }: { plan: PlanKey }) {
  const signedIn = Boolean(await viewerId());

  if (!signedIn) {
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

  if (plan === "free") {
    return (
      <>
        {/* A label in the button's shape, not a control: there is nothing to press. */}
        <p className={buttonStyles("secondary", `${FULL} pointer-events-none`, "xl")}>Current plan</p>
        <p className={note}>You&apos;re on Free.</p>
      </>
    );
  }

  return (
    <>
      <Button variant="action" size="xl" disabled aria-describedby="pro-checkout-note" className={FULL}>
        <UpgradeLabel />
      </Button>
      <p id="pro-checkout-note" className={note}>
        Pro checkout opens soon.
      </p>
    </>
  );
}

/** Same size, no label, while the session is read. */
export function PlanActionSkeleton() {
  return <span aria-hidden className="block h-14 w-full rounded-full bg-sand" />;
}
