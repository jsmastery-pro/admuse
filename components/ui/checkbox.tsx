import { Check } from "lucide-react";
import { cx } from "@/lib/cx";
import { focusRing } from "./styles";

type CheckboxProps = Omit<React.ComponentProps<"input">, "type" | "className"> & {
  label: string;
  className?: string;
};

/** A native checkbox, styled: teal when checked. */
export function Checkbox({ label, className, ...props }: CheckboxProps) {
  return (
    <label
      className={cx(
        "inline-flex cursor-pointer items-center gap-3 text-sm text-ink",
        "has-disabled:cursor-not-allowed has-disabled:opacity-50",
        className,
      )}
    >
      <span className="relative inline-flex size-5 shrink-0">
        <input
          type="checkbox"
          className={cx(
            "peer size-5 cursor-pointer appearance-none disabled:cursor-not-allowed rounded-check border border-line bg-cream transition",
            "checked:border-teal checked:bg-teal",
            focusRing,
          )}
          {...props}
        />
        <Check
          aria-hidden
          className="pointer-events-none absolute inset-0 m-auto size-4 text-cream opacity-0 peer-checked:opacity-100"
          strokeWidth={3}
        />
      </span>
      {label}
    </label>
  );
}
