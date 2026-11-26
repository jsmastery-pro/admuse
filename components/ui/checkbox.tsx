import { Check } from "lucide-react";
import { cx } from "@/lib/cx";
import { focusRing } from "./styles";

const SIZES = {
  /** 20 px box, ink label: forms inside panels. */
  md: { label: "gap-3 text-sm text-ink", box: "size-5", check: "size-4" },
  /** 28 px box, muted 18 px label: the sign-in and sign-up pages (plan 04). */
  lg: { label: "gap-4 text-md text-ink-muted", box: "size-7", check: "size-5" },
} as const;

type CheckboxProps = Omit<React.ComponentProps<"input">, "type" | "className" | "size"> & {
  /** Text, or text with links (e.g. Terms of Service). */
  label: React.ReactNode;
  size?: keyof typeof SIZES;
  className?: string;
};

/** A native checkbox, styled: teal when checked (the brighter teal at `lg`, as the auth designs draw it). */
export function Checkbox({ label, size = "md", className, ...props }: CheckboxProps) {
  const s = SIZES[size];
  return (
    <label
      className={cx(
        "inline-flex cursor-pointer items-center",
        "has-disabled:cursor-not-allowed has-disabled:opacity-50",
        s.label,
        className,
      )}
    >
      <span className={cx("relative inline-flex shrink-0", s.box)}>
        <input
          type="checkbox"
          className={cx(
            "peer cursor-pointer appearance-none rounded-check border border-line bg-cream transition disabled:cursor-not-allowed",
            s.box,
            size === "lg" ? "checked:border-teal-bright checked:bg-teal-bright" : "checked:border-teal checked:bg-teal",
            focusRing,
          )}
          {...props}
        />
        <Check
          aria-hidden
          className={cx("pointer-events-none absolute inset-0 m-auto text-cream opacity-0 peer-checked:opacity-100", s.check)}
          strokeWidth={3}
        />
      </span>
      <span>{label}</span>
    </label>
  );
}
