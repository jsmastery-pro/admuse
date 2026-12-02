import { Suspense } from "react";
import { Barcode } from "@/components/ui/barcode";
import { CornerFrame } from "@/components/ui/corner-frame";
import { InlineError } from "@/components/studio/inline-error";
import { PortraitCard, PortraitCardSkeleton } from "./portrait-card";
import { ProfileNav, type ProfileSection } from "./profile-nav";

/**
 * The two framed columns of every profile page (plan 13): the portrait card and the
 * menu on the left, the page on the right. Below 1024 px the card hides (as Pricing's
 * photo does) and the menu becomes a row above the page.
 */
export function ProfileFrame({ active, children }: { active: ProfileSection; children: React.ReactNode }) {
  return (
    <main className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start xl:grid-cols-[26rem_minmax(0,1fr)]">
      <CornerFrame size="lg" className="flex min-w-0 flex-col gap-8 p-3 lg:p-6">
        <div className="hidden lg:block">
          <InlineError message="Couldn't load your photo.">
            <Suspense fallback={<PortraitCardSkeleton />}>
              <PortraitCard />
            </Suspense>
          </InlineError>
        </div>
        <ProfileNav active={active} />
        <Barcode value="ADMUSE-CREATIVE-PROFILE-2026" size="h-5 w-40" className="mt-4 hidden lg:block" />
      </CornerFrame>

      <CornerFrame size="lg" className="flex min-w-0 flex-col gap-6 overflow-x-clip px-4 py-8 md:px-8 lg:py-10">
        {children}
      </CornerFrame>
    </main>
  );
}
