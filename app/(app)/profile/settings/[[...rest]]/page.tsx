import { Suspense } from "react";
import type { Metadata } from "next";
import { UserProfile } from "@clerk/nextjs";
import { userProfileAppearance } from "@/components/auth/appearance";
import { InlineError } from "@/components/studio/inline-error";
import { DeletePanel } from "@/components/profile/delete-panel";
import { PanelSkeleton } from "@/components/profile/plan-panel";
import { ProfileFrame } from "@/components/profile/profile-frame";

export const metadata: Metadata = { title: "Account Settings · AdMuse" };

/**
 * `/profile/settings/…` (plan 13): Clerk's own account screens (name, photo, email,
 * password, Google, sessions), embedded with path routing, so `/profile/settings/security`
 * opens Security. Clerk owns identity; we never store any of it. Below it, our Delete
 * account, which removes our data before the Clerk user.
 */
export default function SettingsPage() {
  return (
    <ProfileFrame active="settings">
      <div>
        <h1 className="font-display text-h1 font-bold tracking-display md:text-display">Account Settings</h1>
        <p className="mt-2 text-lg">Your name, photo, email, password and sign-in methods</p>
      </div>

      {/* Path routing reads the URL (usePathname), so it streams behind Suspense (Cache Components). */}
      <Suspense fallback={<PanelSkeleton className="h-120" />}>
        <UserProfile
          routing="path"
          path="/profile/settings"
          appearance={userProfileAppearance}
          fallback={<PanelSkeleton className="h-120" />}
        />
      </Suspense>

      <InlineError message="Couldn't load this section.">
        <Suspense fallback={<PanelSkeleton className="h-56" />}>
          <DeletePanel />
        </Suspense>
      </InlineError>
    </ProfileFrame>
  );
}
