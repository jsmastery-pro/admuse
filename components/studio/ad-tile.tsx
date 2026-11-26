import { Clock, Sparkles, TriangleAlert, type LucideIcon } from "lucide-react";
import { CornerFrame } from "@/components/ui/corner-frame";
import { Glow } from "@/components/ui/glow";
import { ImageTile } from "@/components/ui/image-tile";
import { focusRing } from "@/components/ui/styles";
import { cx } from "@/lib/cx";
import type { Ad } from "@/lib/data/types";

type AdTileProps = {
  ad: Ad;
  /** "Ad 3": the ad's number in this chat, for labels. */
  label: string;
  selected?: boolean;
  onSelect?: () => void;
  /** Image size hint for the browser. */
  sizes: string;
  /** Size of the square, e.g. "size-28". */
  className?: string;
};

const PENDING: Record<"queued" | "running" | "failed", { text: string; icon: LucideIcon }> = {
  queued: { text: "Waiting", icon: Clock },
  running: { text: "Generating", icon: Sparkles },
  failed: { text: "Failed", icon: TriangleAlert },
};

/**
 * One ad, square, in whichever state it's in:
 * waiting (sand, brackets), generating (soft glow), done (the image, selectable)
 * or failed (danger border). Status is text and an icon; there's no progress bar.
 */
export function AdTile({ ad, label, selected, onSelect, sizes, className }: AdTileProps) {
  if (ad.status === "succeeded" && ad.formats) {
    return (
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={`${label}: ${ad.alt}`}
        className={cx(
          "aspect-square shrink-0 rounded-tile transition",
          "ring-teal ring-offset-2 ring-offset-cream aria-pressed:ring-3 not-aria-pressed:hover:ring-2 not-aria-pressed:hover:ring-line-soft",
          focusRing,
          className,
        )}
      >
        <ImageTile src={ad.formats["1:1"].url} alt="" sizes={sizes} className="size-full" />
      </button>
    );
  }

  const { text, icon: Icon } = PENDING[ad.status === "succeeded" ? "failed" : ad.status];
  return (
    <div
      role="img"
      aria-label={`${label}: ${text.toLowerCase()}`}
      className={cx(
        "relative isolate flex aspect-square shrink-0 flex-col items-center justify-center gap-2 overflow-hidden rounded-tile",
        ad.status === "queued" && "bg-sand",
        ad.status === "running" && "bg-mint-soft",
        ad.status === "failed" && "border border-danger bg-cream text-danger",
        className,
      )}
    >
      {ad.status === "queued" && (
        <div className="absolute inset-3">
          <CornerFrame size="sm" className="size-full" />
        </div>
      )}
      {ad.status === "running" && (
        <>
          <Glow tone="teal" className="-z-10 left-1/4 -top-6 rotate-35 motion-safe:animate-pulse" />
          <Glow tone="mint" className="-z-10 right-1/4 -bottom-6 rotate-35 motion-safe:animate-pulse" />
        </>
      )}
      <Icon aria-hidden className="size-5" strokeWidth={1.75} />
      <span className="font-display text-xs font-semibold uppercase tracking-label">{text}</span>
    </div>
  );
}
