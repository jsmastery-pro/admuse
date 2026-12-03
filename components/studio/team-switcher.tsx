"use client";

import { ClerkLoaded, ClerkLoading, OrganizationSwitcher } from "@clerk/nextjs";
import { headerSwitcherAppearance, sidebarSwitcherAppearance } from "@/components/auth/appearance";

/**
 * Personal or a team (plan 19): Clerk's <OrganizationSwitcher />. Picking one changes the
 * session's active organization, and every server read follows it (`requireWorkspace()`).
 * Each switch lands on `/`, a new chat in that workspace, because the chat on screen
 * belongs to the workspace just left. Creating a team makes it active; "Manage team" opens
 * Clerk's team settings (members, invitations, and the Team plan for admins).
 *
 * `sidebar` sits above the account menu from 1280 px; `header` replaces it below that.
 * A client component: Clerk renders it in the browser. While Clerk loads, a sand
 * placeholder holds the space so the row doesn't jump.
 */
export function TeamSwitcher({ place }: { place: "sidebar" | "header" }) {
  const sidebar = place === "sidebar";
  return (
    <>
      <ClerkLoading>
        <span aria-hidden className={sidebar ? "block h-12 w-full rounded-control bg-sand" : "block h-9 w-28 rounded-full bg-sand"} />
      </ClerkLoading>
      <ClerkLoaded>
        <OrganizationSwitcher
          hidePersonal={false}
          afterSelectOrganizationUrl="/"
          afterSelectPersonalUrl="/"
          afterCreateOrganizationUrl="/"
          afterLeaveOrganizationUrl="/"
          appearance={sidebar ? sidebarSwitcherAppearance : headerSwitcherAppearance}
        />
      </ClerkLoaded>
    </>
  );
}
