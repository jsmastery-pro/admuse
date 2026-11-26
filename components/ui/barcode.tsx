import { cx } from "@/lib/cx";

type BarcodeProps = {
  /** The text the bars are derived from. Same value, same bars. */
  value?: string;
  orientation?: "horizontal" | "vertical";
  className?: string;
};

type Bar = { at: number; size: number };

/** Turn each character into one bar (1–3 units wide) and a gap (1–2 units). */
function barsFor(value: string): { bars: Bar[]; length: number } {
  const bars: Bar[] = [];
  let at = 0;
  for (const char of value) {
    const code = char.charCodeAt(0);
    const size = (code % 3) + 1;
    bars.push({ at, size });
    at += size + ((code >> 2) % 2) + 1;
  }
  return { bars, length: at };
}

/** A decorative barcode. Not scannable; purely ornament. */
export function Barcode({
  value = "ADMUSE-DESIGN-SYSTEM-2026",
  orientation = "horizontal",
  className,
}: BarcodeProps) {
  const { bars, length } = barsFor(value);
  const horizontal = orientation === "horizontal";
  return (
    <svg
      aria-hidden
      viewBox={horizontal ? `0 0 ${length} 10` : `0 0 10 ${length}`}
      preserveAspectRatio="none"
      className={cx("text-ink", horizontal ? "h-9 w-36" : "h-44 w-5", className)}
    >
      {bars.map((bar) =>
        horizontal ? (
          <rect key={bar.at} x={bar.at} y={0} width={bar.size} height={10} fill="currentColor" />
        ) : (
          <rect key={bar.at} x={0} y={bar.at} width={10} height={bar.size} fill="currentColor" />
        ),
      )}
    </svg>
  );
}
