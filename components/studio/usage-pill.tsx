import { Zap } from "lucide-react";
import { Tag } from "@/components/ui/tag";
import type { Usage } from "@/lib/data/types";

/** "3 generations left" this month (just "3 left" on phones). */
export function UsagePill({ usage }: { usage: Usage }) {
  const left = Math.max(0, usage.limit - usage.used);
  return (
    <Tag tone="mint" className="whitespace-nowrap">
      {/* The icon is dropped on phones so the header keeps logo and actions on one row. */}
      <Zap aria-hidden className="hidden size-4 md:block" strokeWidth={2} />
      <span>
        {left}
        <span className="hidden md:inline"> {left === 1 ? "generation" : "generations"}</span> left
        <span className="sr-only"> this month, of {usage.limit}</span>
      </span>
    </Tag>
  );
}

/** Same size, no number, while usage loads. */
export function UsagePillSkeleton() {
  return (
    <Tag tone="sand" className="w-20 md:w-48">
      <span className="sr-only">Loading usage</span>
    </Tag>
  );
}
