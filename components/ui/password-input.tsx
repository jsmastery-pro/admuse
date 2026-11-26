"use client";

import { useState } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { Input, type InputProps } from "./input";
import { focusRing } from "./styles";

type PasswordInputProps = Omit<InputProps, "type" | "trailing">;

/** A password field with a show/hide toggle. The only client component in the kit. */
export function PasswordInput({ icon = LockKeyhole, disabled, ...props }: PasswordInputProps) {
  const [shown, setShown] = useState(false);
  const Toggle = shown ? EyeOff : Eye;
  // The auth pages' fields draw a 24 px eye; the rest of the kit uses 20 px.
  const big = props.size === "field" || props.size === "field-xl";

  return (
    <Input
      {...props}
      icon={icon}
      disabled={disabled}
      type={shown ? "text" : "password"}
      trailing={
        <button
          type="button"
          onClick={() => setShown((value) => !value)}
          disabled={disabled}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className={`inline-flex size-8 items-center justify-center rounded-full text-ink disabled:cursor-not-allowed ${focusRing}`}
        >
          <Toggle aria-hidden className={big ? "size-6" : "size-5"} strokeWidth={1.75} />
        </button>
      }
    />
  );
}
