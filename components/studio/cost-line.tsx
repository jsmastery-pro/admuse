import Link from "next/link";
import { focusRing } from "@/components/ui/styles";
import type { Usage } from "@/lib/data/types";

/**
 * What the next press costs and how many generations are left of the plan's month (plan 12):
 * "Uses 2 · 3 of 10 left this month." When it doesn't fit, it says so, and Free users get a
 * way to Pro. The server decides for real (the conditional charge); this only explains.
 */
export function CostLine({ usage, cost }: { usage: Usage; cost: number }) {
  const left = Math.max(0, usage.limit - usage.used);
  if (left >= cost) {
    return (
      <p className="text-xs text-ink-muted">
        Uses {cost} · {left} of {usage.limit} left this month.
      </p>
    );
  }
  return (
    <p className="text-xs text-ink-muted">
      Not enough generations left this month.
      {usage.plan === "free" && (
        <>
          {" "}
          <Link href="/pricing" className={`rounded-full font-medium text-ink underline ${focusRing}`}>
            Upgrade to Pro
          </Link>
        </>
      )}
    </p>
  );
}
