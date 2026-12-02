import { CornerFrame } from "@/components/ui/corner-frame";
import { cx } from "@/lib/cx";

type StudioPanelProps = {
  /** Read by screen readers as the region's name. */
  label: string;
  id?: string;
  /** Classes for the outer bordered box (grid placement, height). */
  className?: string;
  /** Classes for the content box inside the brackets (layout, scrolling). */
  innerClassName?: string;
  children: React.ReactNode;
};

/**
 * A studio column: thin-bordered rounded panel with corner brackets inset 12 px.
 * The brackets sit on a frame that never scrolls; the content box inside it does, so a
 * scrolled panel keeps its bottom brackets at its bottom edge (not over the prompt).
 */
export function StudioPanel({ label, id, className, innerClassName, children }: StudioPanelProps) {
  return (
    <section
      id={id}
      aria-label={label}
      className={cx("scroll-mt-4 rounded-panel border border-line p-3", className)}
    >
      <CornerFrame size="lg" className="h-full">
        <div className={cx("h-full px-3 py-8", innerClassName)}>{children}</div>
      </CornerFrame>
    </section>
  );
}
