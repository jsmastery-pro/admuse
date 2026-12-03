import { Gauge, Layers } from "lucide-react";
import { getPersonalEntitlements, requireUserId } from "@/lib/auth";
import { getUsage } from "@/lib/data/usage";
import { divider, panel, statHeading } from "./panel";

/**
 * This month's generations, used and left (plan 13), from `UsageMonth` (plan 12).
 * The design's ∞ would claim unlimited; both plans have a limit, so it's a number.
 */
export async function UsagePanel() {
  const userId = await requireUserId();
  const usage = await getUsage(userId, await getPersonalEntitlements());
  const left = Math.max(0, usage.limit - usage.used);
  return (
    <section aria-labelledby="usage-title" className={`${panel} grid md:grid-cols-3 md:items-center`}>
      <div className="p-5 md:px-8">
        <h2 id="usage-title" className={statHeading}>
          Usage
        </h2>
        <p className="mt-1 text-sm">Your monthly generation usage</p>
      </div>
      <Stat icon={Layers} value={usage.used} label="Generations used" />
      <Stat icon={Gauge} value={left} label={`Remaining of ${usage.limit}`} />
    </section>
  );
}

function Stat({ icon: Icon, value, label }: { icon: typeof Layers; value: number; label: string }) {
  return (
    <div className={`flex items-center gap-5 p-5 md:my-5 md:px-8 md:py-0 ${divider}`}>
      <Icon aria-hidden className="size-10 shrink-0" strokeWidth={1.25} />
      <p className="flex flex-col">
        <span className="font-display text-stat font-bold">{value}</span>
        <span className="text-md">{label}</span>
      </p>
    </div>
  );
}
