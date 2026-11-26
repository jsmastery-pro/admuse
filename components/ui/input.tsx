import { useId } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "@/lib/cx";
import { focusRing } from "./styles";

/**
 * Heights, text and insets per size. `field` and `field-xl` are the standalone
 * form pages' fields (sign-in, sign-up; plan 04): 18 px text, a 24 px icon 28 px
 * in, text starting 88 px in, as the designs draw them.
 */
const SIZES = {
  md: { input: "h-10 text-sm", icon: "left-4 size-5", withIcon: "pl-12", plain: "pl-4", trailing: "right-1", withTrailing: "pr-12" },
  lg: { input: "h-12 text-body", icon: "left-4 size-5", withIcon: "pl-14", plain: "pl-4", trailing: "right-1", withTrailing: "pr-14" },
  field: { input: "h-12 text-md", icon: "left-7 size-6", withIcon: "pl-22", plain: "pl-7", trailing: "right-4", withTrailing: "pr-16" },
  "field-xl": { input: "h-14 text-md", icon: "left-7 size-6", withIcon: "pl-22", plain: "pl-7", trailing: "right-4", withTrailing: "pr-16" },
} as const;

export type InputSize = keyof typeof SIZES;

export type InputProps = Omit<React.ComponentProps<"input">, "className" | "size"> & {
  /** Read by screen readers. The design shows placeholders only, so it's visually hidden. */
  label: string;
  icon?: LucideIcon;
  /** Shows a red border and this message under the field. */
  error?: string;
  /** Something inside the left edge that the user can press, e.g. an attach button. Replaces `icon`. */
  leading?: React.ReactNode;
  /** Something inside the right edge, e.g. a show-password button. */
  trailing?: React.ReactNode;
  /** md (40 px) for forms, lg (48 px) for the studio composer, field / field-xl for the auth pages. */
  size?: InputSize;
  /** The typeface of the typed text and placeholder. The sign-in design uses the display face. */
  face?: "sans" | "display";
  className?: string;
};

export function Input({
  label,
  icon: Icon,
  error,
  leading,
  trailing,
  size = "md",
  face = "sans",
  className,
  id,
  ...props
}: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = `${inputId}-error`;
  const s = SIZES[size];

  return (
    <div className={className}>
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <div className="relative">
        {leading && <div className="absolute left-1 top-1/2 -translate-y-1/2">{leading}</div>}
        {Icon && !leading && (
          <Icon
            aria-hidden
            className={cx("pointer-events-none absolute top-1/2 -translate-y-1/2 text-ink", s.icon)}
            strokeWidth={1.75}
          />
        )}
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cx(
            "w-full rounded-full border border-line bg-cream text-ink transition",
            s.input,
            face === "display" ? "font-display" : "font-sans",
            "placeholder:text-ink-muted",
            "aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-50",
            focusRing,
            Icon || leading ? s.withIcon : s.plain,
            trailing ? s.withTrailing : "pr-4",
          )}
          {...props}
        />
        {trailing && <div className={cx("absolute top-1/2 -translate-y-1/2", s.trailing)}>{trailing}</div>}
      </div>
      {error && (
        <p id={errorId} className="mt-1 px-4 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
