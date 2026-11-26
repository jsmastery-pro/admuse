import { CornerFrame } from "@/components/ui/corner-frame";
import { cx } from "@/lib/cx";

type StudioPanelProps = {
  /** Read by screen readers as the region's name. */
  label: string;
  id?: string;
  /** Classes for the outer bordered box (grid placement, height). */
  className?: string;
  /** Classes for the inner frame (layout of the content). */
  innerClassName?: string;
  children: React.ReactNode;
};

/** A studio column: thin-bordered rounded panel with corner brackets inset 12 px. */
export function StudioPanel({ label, id, className, innerClassName, children }: StudioPanelProps) {
  return (
    <section
      id={id}
      aria-label={label}
      className={cx("scroll-mt-4 rounded-panel border border-line p-3", className)}
    >
      <CornerFrame size="lg" className={cx("h-full p-6 md:p-8", innerClassName)}>
        {children}
      </CornerFrame>
    </section>
  );
}
