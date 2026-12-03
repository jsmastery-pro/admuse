import Link from "next/link";
import { focusRing } from "@/components/ui/styles";
import type { Usage } from "@/lib/data/types";

/**
 * What the next press costs and how many generations are left of the plan's month (plan 12):
 * "Uses 2 · 3 of 10 left this month." When it doesn't fit, it says so, and Free users get a
 * way to Pro. A team without the Team plan can't generate at all (plan 19), so it says that.
 * The server decides for real (the conditional charge); this only explains.
 */
export function CostLine({ usage, cost }: { usage: Usage; cost: number }) {
  const left = Math.max(0, usage.limit - usage.used);
  if (usage.plan === "free_team") {
    return (
      <p className="text-xs text-ink-muted">
        Generating in a team needs the Team plan.{" "}
        <Link href="/pricing" className={`rounded-full font-medium text-ink underline ${focusRing}`}>
          See Team
        </Link>
      </p>
    );
  }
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
