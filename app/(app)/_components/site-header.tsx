import { Suspense } from "react";
import Link from "next/link";
import { AppHeader, type HeaderSection } from "@/components/ui/app-header";
import { Avatar } from "@/components/ui/avatar";
import { focusRing } from "@/components/ui/styles";
import { UsagePill, UsagePillSkeleton } from "@/components/studio/usage-pill";
import { requireUserId } from "@/lib/auth";
import { getUsage } from "@/lib/data/usage";

// PLACEHOLDER (Unsplash): stands in for the user's photo until Clerk's <UserButton /> takes this slot.
const AVATAR = "https://images.unsplash.com/photo-1624996658795-2930ad6e90aa";

async function HeaderUsage() {
  const userId = await requireUserId();
  return <UsagePill usage={await getUsage(userId)} />;
}

/**
 * The header for signed-in screens. Each section's layout says which link is
 * active, so the header never reads the URL and stays in the static shell;
 * only the usage number streams in.
 */
export function SiteHeader({ active }: { active: HeaderSection }) {
  return (
    <AppHeader
      active={active}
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
  );
}
