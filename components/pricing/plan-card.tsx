import { Check } from "lucide-react";
import { Glow } from "@/components/ui/glow";
import { Tag } from "@/components/ui/tag";
import { PLANS, planLines, type PlanKey } from "@/lib/plans";

type PlanCardProps = {
  plan: PlanKey;
  /** The button at the bottom, which depends on who is looking (`PlanAction`). */
  children: React.ReactNode;
};

/**
 * One plan, as drawn: tag, price, blurb, a divider, the bullets, and a full-width
 * button pinned to the bottom so both cards' buttons line up. Every number comes from
 * `lib/plans.ts`. Pro gets a teal glow in its top-right corner.
 */
export function PlanCard({ plan: key, children }: PlanCardProps) {
  const plan = PLANS[key];
  const titleId = `plan-${key}`;
  return (
    <article
      aria-labelledby={titleId}
      className="relative flex flex-col overflow-hidden rounded-media border border-line px-6 py-8 md:px-8 md:py-10 xl:px-11"
    >
      {key === "pro" && <Glow tone="teal" className="-right-2 -top-16 h-80 w-20 -rotate-45 opacity-70" />}

      <h2 id={titleId} className="relative">
        <Tag tone="mint" size="lg">
          {plan.name}
        </Tag>
      </h2>

      <p className="relative mt-6 flex items-baseline gap-3">
        <span className="font-display text-h1 font-bold tracking-display md:text-hero">${plan.priceUsd}</span>
        <span className="text-lg">/ month</span>
      </p>
      <p className="relative mt-6 max-w-80 text-lg">{plan.blurb}</p>

      <hr className="my-8 border-line-soft" />

      <ul className="space-y-4 text-lg">
        {planLines(key).map((line) => (
          <li key={line.rest} className="flex gap-4">
            <Check aria-hidden className="mt-0.5 size-6 shrink-0" strokeWidth={2.5} />
            <span>
              {line.strong && <strong className="font-semibold">{line.strong}</strong>}
              {line.rest}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-10">{children}</div>
    </article>
  );
}
