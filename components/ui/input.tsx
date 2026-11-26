import { useId } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "@/lib/cx";
import { focusRing } from "./styles";

export type InputProps = Omit<React.ComponentProps<"input">, "className"> & {
  /** Read by screen readers. The design shows placeholders only, so it's visually hidden. */
  label: string;
  icon?: LucideIcon;
  /** Shows a red border and this message under the field. */
  error?: string;
  /** Something inside the right edge, e.g. a show-password button. */
  trailing?: React.ReactNode;
  className?: string;
};

export function Input({ label, icon: Icon, error, trailing, className, id, ...props }: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = `${inputId}-error`;

  return (
    <div className={className}>
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <div className="relative">
        {Icon && (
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
            "h-10 w-full rounded-full border border-line bg-cream text-sm text-ink transition",
            "placeholder:text-ink-muted",
            "aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-50",
            focusRing,
            Icon ? "pl-12" : "pl-4",
            trailing ? "pr-12" : "pr-4",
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
