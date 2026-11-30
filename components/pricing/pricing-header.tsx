import { SiteHeader } from "@/app/(app)/_components/site-header";
import { ForgetOnClose } from "@/components/auth/forget-on-close";
import { AppHeader } from "@/components/ui/app-header";
import { viewerId } from "./viewer";

/** The signed-out header, with Pricing marked. Also the fallback while the session is read. */
export const publicPricingHeader = <AppHeader variant="public" active="pricing" />;

/**
 * Pricing is public, so its header depends on who is looking. Signed in, it's the app
 * header with the usage pill. There is no sidebar here, so the account menu shows at
 * every width. Signed out, it's the header from sign-in and sign-up.
 */
export async function PricingHeader() {
  if (!(await viewerId())) return publicPricingHeader;
  return (
    <>
      {/* Remember me unchecked: sign out once the browser has been closed (plan 04). */}
      <ForgetOnClose />
      <SiteHeader active="pricing" accountMenu="always" />
    </>
  );
}
