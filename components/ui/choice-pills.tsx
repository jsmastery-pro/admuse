import { cx } from "@/lib/cx";
import { peerFocusRing } from "./styles";

type Option = { value: string; label: string; disabled?: boolean };

type ChoicePillsProps = {
  /** Form field name; the chosen value submits under it. */
  name: string;
  /** Read by screen readers as the group's name. */
  legend: string;
  options: Option[];
  defaultValue?: string;
  /** Controlled use: the chosen value, with `onValueChange`. Needs a client parent. */
  value?: string;
  onValueChange?: (value: string) => void;
  className?: string;
};

/**
 * Pick one of a few options (e.g. 1:1, 4:5, 16:9). A native radio group styled
 * as pills: works without JavaScript and keeps arrow-key navigation.
 */
export function ChoicePills({
  name,
  legend,
  options,
  defaultValue,
  value,
  onValueChange,
  className,
}: ChoicePillsProps) {
  const controlled = value !== undefined;
  return (
    <fieldset className={cx("flex flex-wrap gap-3", className)}>
      <legend className="sr-only">{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className="relative">
          <input
            type="radio"
            name={name}
            value={option.value}
            {...(controlled
              ? { checked: option.value === value, onChange: () => onValueChange?.(option.value) }
              : { defaultChecked: option.value === defaultValue })}
            disabled={option.disabled}
            className="peer sr-only"
          />
          <span
            className={cx(
              "inline-flex h-8 min-w-18 cursor-pointer items-center justify-center rounded-full border border-line/25 px-4",
              "font-display text-sm font-medium text-ink transition",
              "peer-not-checked:peer-enabled:hover:bg-sand peer-checked:border-mint peer-checked:bg-mint",
              "peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
              peerFocusRing,
            )}
          >
            {option.label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
