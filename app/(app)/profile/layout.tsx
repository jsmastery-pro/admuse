import { SiteHeader } from "../_components/site-header";

/**
 * Profile pages (plan 13): the header without an active link (Profile is in the account
 * menu), the bell as drawn, and the account menu at every width (no sidebar). The page
 * scrolls, unlike the studio.
 */
export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-360 flex-1 flex-col gap-6 p-4 md:p-6">
      <SiteHeader accountMenu="always" bell />
      {children}
    </div>
  );
}
