import { cx } from "@/lib/cx";

type PanelProps = {
  title?: string;
  /** Lighter text after the title, e.g. "(8pt system)". */
  aside?: string;
  id?: string;
  className?: string;
  children: React.ReactNode;
};

/** A rounded, thin-bordered section with an uppercase display title. */
export function Panel({ title, aside, id, className, children }: PanelProps) {
  return (
    <section
      id={id}
      aria-label={title}
      className={cx("scroll-mt-6 rounded-panel border border-line p-4 md:px-6 md:py-5", className)}
    >
      {title && (
        <h2 className="mb-6 font-display text-h2 font-bold uppercase tracking-display">
          {title}
          {aside && <span className="ml-2 text-body font-medium">{aside}</span>}
        </h2>
      )}
      {children}
    </section>
  );
}
