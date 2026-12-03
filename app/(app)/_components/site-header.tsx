import { Suspense } from "react";
import { AppHeader, DecorativeBell, type HeaderSection } from "@/components/ui/app-header";
import { InlineError } from "@/components/studio/inline-error";
import { TeamSwitcher } from "@/components/studio/team-switcher";
import { UsagePill, UsagePillSkeleton } from "@/components/studio/usage-pill";
import { getEntitlements, requireWorkspace } from "@/lib/auth";
import { getUsage } from "@/lib/data/usage";
import { AccountMenu } from "./account-menu";

async function HeaderUsage() {
  const { workspaceId } = await requireWorkspace();
  return <UsagePill usage={await getUsage(workspaceId, await getEntitlements())} />;
}

/**
 * The header for signed-in screens. Each section's layout says which link is
 * active, so the header never reads the URL and stays in the static shell;
 * only the usage number streams in.
 *
 * The account menu lives at the bottom of the studio sidebar from 1280 px; below
 * that the sidebar folds away, so the menu shows here instead (`below-xl`).
 * Pages without the sidebar (pricing, profile) pass `always`. Profile has no nav link
 * (it's in the account menu, plan 13), so it passes no `active`, and shows the bell as drawn.
 */
export function SiteHeader({
  active,
  accountMenu = "below-xl",
  bell = false,
}: {
  active?: HeaderSection;
  accountMenu?: "below-xl" | "always";
  bell?: boolean;
}) {
  return (
    <AppHeader
      active={active}
      actions={
        <>
          <InlineError message="Usage unavailable.">
            <Suspense fallback={<UsagePillSkeleton />}>
              <HeaderUsage />
            </Suspense>
          </InlineError>
          {bell && <DecorativeBell />}
          {/* Plan 19: the team switcher sits in the studio sidebar from 1280 px, here below it. */}
          <div className={accountMenu === "always" ? "hidden sm:flex" : "hidden sm:flex xl:hidden"}>
            <TeamSwitcher place="header" />
          </div>
          <div className={accountMenu === "always" ? "flex" : "flex xl:hidden"}>
            <AccountMenu place="header" />
          </div>
        </>
      }
    />
  );
}
