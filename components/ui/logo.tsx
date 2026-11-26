import { cx } from "@/lib/cx";

type LogoProps = {
  withWordmark?: boolean;
  className?: string;
};

/** The AdMuse mark: three slanted teal strokes, optionally followed by the wordmark. */
export function Logo({ withWordmark = true, className }: LogoProps) {
  return (
    <span className={cx("inline-flex items-center gap-4", className)}>
      <svg
        viewBox="0 0 68 32"
        className="h-8 w-auto text-teal"
        aria-hidden={withWordmark}
        aria-label={withWordmark ? undefined : "AdMuse"}
        role="img"
      >
        <g stroke="currentColor" strokeWidth="11" strokeLinecap="round" fill="none">
          <path d="M9 22 L13 13" />
          <path d="M28 25 L37 7" />
          <path d="M48 25 L57 7" />
        </g>
      </svg>
      {withWordmark && (
        <span className="font-display text-logo font-bold tracking-display">AdMuse</span>
      )}
    </span>
  );
}
