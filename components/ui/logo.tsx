import { cx } from "@/lib/cx";

type LogoProps = {
  withWordmark?: boolean;
  className?: string;
};

/**
 * The AdMuse mark: a dot, then two leaves (rounded at top-left and bottom-right),
 * traced from the sign-in and sign-up designs (plan 04). Optionally followed by the wordmark.
 */
export function Logo({ withWordmark = true, className }: LogoProps) {
  return (
    <span className={cx("inline-flex items-center gap-4", className)}>
      <svg
        viewBox="0 0 66 30"
        className="h-7 w-auto text-teal-bright"
        aria-hidden={withWordmark}
        aria-label={withWordmark ? undefined : "AdMuse"}
        role="img"
      >
        <g fill="currentColor">
          <circle cx="10.5" cy="10" r="9" />
          <path d="M33 1H41V15A14 14 0 0 1 27 29H19V15A14 14 0 0 1 33 1Z" />
          <path d="M57 1H65V14A15 15 0 0 1 50 29H42V16A15 15 0 0 1 57 1Z" />
        </g>
      </svg>
      {withWordmark && (
        <span className="font-display text-logo font-bold tracking-display">AdMuse</span>
      )}
    </span>
  );
}
