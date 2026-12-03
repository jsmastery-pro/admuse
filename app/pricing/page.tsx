import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { PlanAction, PlanActionSkeleton } from "@/components/pricing/plan-action";
import { PlanCard } from "@/components/pricing/plan-card";
import { pricingPhoto } from "@/components/pricing/photo";
import { PricingHeader, publicPricingHeader } from "@/components/pricing/pricing-header";
import { Barcode } from "@/components/ui/barcode";
import { CornerFrame } from "@/components/ui/corner-frame";
import { Glow } from "@/components/ui/glow";
import { Tag } from "@/components/ui/tag";
import { PRICED_PLANS } from "@/lib/plans";

export const metadata: Metadata = { title: "Pricing · AdMuse" };

/**
 * `/pricing` (plan 11): public, on the proxy's allow-list. Everything but the header
 * and the plan buttons is static and comes from `lib/plans.ts`. Those two parts read
 * the session, so they stream in behind Suspense.
 *
 * Its own route, outside `(app)`: that layout fixes the studio to the window height
 * from 1280 px, and this page scrolls.
 */
export default function PricingPage() {
  return (
    <div className="mx-auto flex w-full max-w-360 flex-1 flex-col gap-6 p-4 md:p-6">
      <Suspense fallback={publicPricingHeader}>
        <PricingHeader />
      </Suspense>

      {/* The design's frame sits about 32 px inside the header's edges, like sign-in. */}
      <main className="flex flex-1 flex-col lg:mx-8 xl:mt-12">
        {/* Plan 19: three plans. The intro sits above them (title, then the photo beside it), so each card keeps the width it was drawn at. */}
        <CornerFrame size="lg" className="grid gap-6 px-4 py-10 md:grid-cols-2 md:px-6 lg:grid-cols-3 lg:py-12">
          <section
            aria-labelledby="pricing-title"
            className="grid content-start gap-10 md:col-span-2 md:grid-cols-2 md:items-center lg:col-span-3"
          >
            <div>
              <Tag tone="mint" size="lg">
                Pricing
                <ArrowRight aria-hidden className="size-5" strokeWidth={2} />
              </Tag>
              <h1
                id="pricing-title"
                className="mt-8 font-display text-hero-sm font-bold uppercase tracking-display md:text-hero lg:text-display"
              >
                Choose
                <br />
                {/* Two lines, as drawn. */}
                <span className="whitespace-nowrap">your plan</span>
              </h1>
              <p className="mt-6 max-w-72 text-lg">Generate, edit, and create high-impact product ads with AI.</p>
            </div>

            {/* Hidden on phones, so the plans come first on a small screen. */}
            <CornerFrame size="lg" className="hidden aspect-square w-full max-w-96 p-4 md:block md:justify-self-end">
              <Glow tone="teal" className="-top-12 right-16 rotate-30" />
              <div className="relative size-full overflow-hidden rounded-media bg-sand">
                <Image
                  src={pricingPhoto.src}
                  alt={pricingPhoto.alt}
                  fill
                  sizes="(min-width: 768px) 24rem, 1px"
                  className="object-cover"
                />
              </div>
            </CornerFrame>
          </section>

          {PRICED_PLANS.map((plan) => (
            <PlanCard key={plan} plan={plan}>
              <Suspense fallback={<PlanActionSkeleton />}>
                <PlanAction plan={plan} />
              </Suspense>
            </PlanCard>
          ))}
        </CornerFrame>
      </main>

      <footer className="flex items-center justify-between gap-4 px-2 lg:mx-8">
        <Barcode value="ADMUSE-PRICING-2026" size="h-6 w-40" />
        <p className="flex items-center gap-3 font-display text-sm uppercase tracking-label text-ink-muted">
          AdMuse / Pricing
          <span aria-hidden className="hidden gap-1.5 sm:flex">
            {[0, 1, 2].map((square) => (
              <span key={square} className="size-3 rounded-check bg-ink-muted" />
            ))}
          </span>
        </p>
      </footer>
    </div>
  );
}
