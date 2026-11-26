import { Suspense } from "react";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { focusRing } from "@/components/ui/styles";
import { SiteHeader } from "@/components/studio/site-header";
import { UsagePill, UsagePillSkeleton } from "@/components/studio/usage-pill";
import { requireUserId } from "@/lib/auth";
import { getUsage } from "@/lib/data/usage";

// PLACEHOLDER (Unsplash): stands in for the user's photo until Clerk's <UserButton /> takes this slot.
const AVATAR = "https://images.unsplash.com/photo-1624996658795-2930ad6e90aa";

async function HeaderUsage() {
  const userId = await requireUserId();
  return <UsagePill usage={await getUsage(userId)} />;
}

/** Every signed-in screen: the header, then the page. On desktop the page fills the window. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex w-full max-w-360 flex-1 flex-col gap-6 p-4 md:p-6 lg:h-dvh">
      <SiteHeader
        actions={
          <>
            <Suspense fallback={<UsagePillSkeleton />}>
              <HeaderUsage />
            </Suspense>
            <Link href="/profile" aria-label="Your profile" className={`group rounded-full ${focusRing}`}>
              <Avatar src={AVATAR} alt="" />
            </Link>
          </>
        }
      />
      {children}
    </div>
  );
}
