import { useId } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "@/lib/cx";
import { focusRing } from "./styles";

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
  /** md (40 px) for forms, lg (48 px) for the studio composer. */
  size?: "md" | "lg";
  className?: string;
};

export function Input({
  label,
  icon: Icon,
  error,
  leading,
  trailing,
  size = "md",
  className,
  id,
  ...props
}: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = `${inputId}-error`;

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
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink"
            strokeWidth={1.75}
          />
        )}
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cx(
            "w-full rounded-full border border-line bg-cream text-ink transition",
            size === "lg" ? "h-12 text-body" : "h-10 text-sm",
            "placeholder:text-ink-muted",
            "aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-50",
            focusRing,
            Icon || leading ? (size === "lg" ? "pl-14" : "pl-12") : "pl-4",
            trailing ? (size === "lg" ? "pr-14" : "pr-12") : "pr-4",
          )}
          {...props}
        />
        {trailing && <div className="absolute right-1 top-1/2 -translate-y-1/2">{trailing}</div>}
      </div>
      {error && (
        <p id={errorId} className="mt-1 px-4 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
