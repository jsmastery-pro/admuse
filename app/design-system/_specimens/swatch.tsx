import { cx } from "@/lib/cx";

type SwatchProps = {
  name: string;
  hex: string;
  /** The token's background utility, written out so Tailwind sees it, e.g. "bg-mint". */
  fill: string;
};

export function Swatch({ name, hex, fill }: SwatchProps) {
  return (
    <figure>
      <div className={cx("h-20 rounded-tile", fill, fill === "bg-cream" && "border border-line")} />
      <figcaption className="mt-2 text-sm">
        <span className="block font-semibold">{name}</span>
        <span className="block font-display uppercase tracking-label text-ink-muted">{hex}</span>
      </figcaption>
    </figure>
  );
}
