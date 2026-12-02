import { Suspense } from "react";
import type { Metadata } from "next";
import { Barcode } from "@/components/ui/barcode";
import { Glow } from "@/components/ui/glow";
import { InlineError } from "@/components/studio/inline-error";
import { AccountPanel } from "@/components/profile/account-panel";
import { Identity, IdentitySkeleton } from "@/components/profile/identity";
import { statHeading } from "@/components/profile/panel";
import { PanelSkeleton, PlanPanel } from "@/components/profile/plan-panel";
import { ProfileFrame } from "@/components/profile/profile-frame";
import { UsagePanel } from "@/components/profile/usage-panel";

export const metadata: Metadata = { title: "Profile · AdMuse" };

/**
 * `/profile` (plan 13), drawn from the profile design. Each part reads its own data
 * behind Suspense (identity and account from Clerk, plan from Clerk Billing, usage from
 * our database), so one slow or failed source doesn't hold up the rest.
 */
export default function ProfilePage() {
  return (
    <ProfileFrame active="profile">
      <div className="relative">
        <h1 className="font-display text-h1 font-bold tracking-display md:text-display">My Profile</h1>
        <p className="mt-2 text-lg">Manage your account and subscription</p>
        <Glow tone="mint" className="-top-4 right-32 hidden h-48 w-6 rotate-45 md:block" />
        <Barcode
          value="ADMUSE-PROFILE"
          orientation="vertical"
          size="h-40 w-3"
          className="absolute -top-2 right-0 hidden md:block"
        />
      </div>

      <InlineError message="Couldn't load your details.">
        <Suspense fallback={<IdentitySkeleton />}>
          <Identity />
        </Suspense>
      </InlineError>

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

      <h2 id="account-title" className={`mt-2 ${statHeading}`}>
        Account
      </h2>
      <InlineError message="Couldn't load your account.">
        <Suspense fallback={<PanelSkeleton className="h-48" />}>
          <AccountPanel />
        </Suspense>
      </InlineError>
    </ProfileFrame>
  );
}
