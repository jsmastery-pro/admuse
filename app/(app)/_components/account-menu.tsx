import { ClerkLoaded, ClerkLoading, UserButton } from "@clerk/nextjs";
import { headerMenuAppearance, sidebarMenuAppearance } from "@/components/auth/appearance";

/**
 * The account menu: Clerk's <UserButton /> (Manage account, Sign out).
 * `sidebar` shows the avatar and name, at the bottom of the studio sidebar from 1280 px;
 * `header` shows the avatar only, for widths where the sidebar folds away.
 * While Clerk loads, a sand placeholder holds the space so the row doesn't jump.
 */
export function AccountMenu({ place }: { place: "sidebar" | "header" }) {
  const sidebar = place === "sidebar";
  return (
    <>
      <ClerkLoading>
        {sidebar ? (
          <span aria-hidden className="flex items-center gap-3 p-2">
            <span className="size-10 rounded-full bg-sand" />
            <span className="h-4 w-28 rounded-full bg-sand" />
          </span>
        ) : (
          <span aria-hidden className="block size-10 rounded-full bg-sand md:size-12" />
        )}
      </ClerkLoading>
      <ClerkLoaded>
        <UserButton showName={sidebar} appearance={sidebar ? sidebarMenuAppearance : headerMenuAppearance} />
      </ClerkLoaded>
    </>
  );
}
