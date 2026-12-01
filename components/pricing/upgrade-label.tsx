import { ArrowRight } from "lucide-react";

/** "Upgrade to Pro" with the arrow at the right edge and the label centred, as drawn (plan 11). */
export function UpgradeLabel() {
  return (
    <>
      <span aria-hidden className="size-6 shrink-0" />
      <span className="flex-1 text-center">Upgrade to Pro</span>
      <ArrowRight aria-hidden className="size-6 shrink-0" strokeWidth={2} />
    </>
  );
}
