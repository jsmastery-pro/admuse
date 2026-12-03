"use client";

import { SendHorizontal, type LucideIcon } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";

type ComposerProps = {
  prompt: string;
  onPromptChange: (prompt: string) => void;
  /** Shown under the field when the prompt is invalid. */
  error?: string | null;
  placeholder: string;
  /** Decorative icon on the left that shows the mode (e.g. Sparkles, Pencil)… */
  icon?: LucideIcon;
  /** …or a control the user can press there (e.g. attach a photo). */
  leading?: React.ReactNode;
  inputRef?: React.Ref<HTMLInputElement>;
  /** Submitting is blocked (e.g. no generations left). */
  disabled?: boolean;
  onSubmit: () => void;
  /** The pill row and cost line under the field. Buttons with type="submit" submit the form. */
  children?: React.ReactNode;
  /** One line of status after a submit, read out by screen readers. */
  notice?: string | null;
};

/** The prompt field: a large pill input with a send button, then the action pills. */
export function Composer({
  prompt,
  onPromptChange,
  error,
  placeholder,
  icon,
  leading,
  inputRef,
  disabled,
  onSubmit,
  children,
  notice,
}: ComposerProps) {
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled) onSubmit();
      }}
      className="flex flex-col gap-4"
    >
      <Input
        ref={inputRef}
        size="lg"
        label="Prompt"
        name="prompt"
        autoComplete="off"
        value={prompt}
        onChange={(event) => onPromptChange(event.target.value)}
        placeholder={placeholder}
        icon={icon}
        leading={leading}
        error={error ?? undefined}
        trailing={<IconButton type="submit" icon={SendHorizontal} label="Send" bordered={false} disabled={disabled} />}
      />
      {children}
      {/* Always rendered, so screen readers hear a new notice; takes no space while empty, so the
          composer sits at the bottom of its panel. */}
      <p role="status" className="text-sm text-ink-muted empty:-mt-4">
        {notice}
      </p>
    </form>
  );
}
