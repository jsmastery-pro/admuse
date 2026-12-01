import Link from "next/link";
import { Zap } from "lucide-react";
import { Tag, tagStyles } from "@/components/ui/tag";
import { focusRing } from "@/components/ui/styles";
import type { Usage } from "@/lib/data/types";

/**
 * The plan and this month's generations left: "FREE · 3 left" (just "3 left" on phones).
 * A link to /pricing, where Free can upgrade and Pro can manage the plan (plan 12).
 */
export function UsagePill({ usage }: { usage: Usage }) {
  const left = Math.max(0, usage.limit - usage.used);
  return (
    <Link
      href="/pricing"
      // Small on phones, so "198 left" still fits beside the logo; the md tag size from 768 px.
      className={tagStyles("mint", "sm", `whitespace-nowrap transition hover:border-teal md:px-4 md:text-sm ${focusRing}`)}
      aria-label={`${usage.planName} plan: ${left} of ${usage.limit} generations left this month. See plans.`}
    >
      {/* The icon and plan are dropped on phones so the header keeps logo and actions on one row. */}
      <Zap aria-hidden className="hidden size-4 md:block" strokeWidth={2} />
      <span aria-hidden>
        <span className="hidden md:inline">{usage.planName} · </span>
        {left} left
      </span>
    </Link>
  );
}

/** Same size, no number, while usage loads. */
export function UsagePillSkeleton() {
  return (
    <Tag tone="sand" className="w-20 md:w-40">
      <span className="sr-only">Loading usage</span>
    </Tag>
  );
}
