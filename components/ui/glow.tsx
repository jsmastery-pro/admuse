import { cx } from "@/lib/cx";

type GlowProps = {
  tone?: "mint" | "teal";
  /** Position, size and rotation, e.g. "left-8 top-20 rotate-30". */
  className?: string;
};

/** A soft, blurred streak of color. Place it inside a `relative` parent. */
export function Glow({ tone = "teal", className }: GlowProps) {
  return (
    <span
      aria-hidden
      className={cx(
        "pointer-events-none absolute h-40 w-5 rounded-full bg-linear-to-b from-transparent to-transparent opacity-80 blur-glow",
        tone === "teal" ? "via-teal" : "via-mint",
        className,
      )}
    />
  );
}
