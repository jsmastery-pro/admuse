import { UserRound } from "lucide-react";
import { Logo } from "@/components/ui/logo";
import { cx } from "@/lib/cx";
import { When } from "./when";

type MessageBubbleProps = {
  role: "user" | "assistant";
  createdAt: string;
  /** Things under the bubble, in the same column (e.g. the ad tiles). */
  below?: React.ReactNode;
  children: React.ReactNode;
};

/** One turn of the conversation: a round avatar and a bordered bubble with its time. */
export function MessageBubble({ role, createdAt, below, children }: MessageBubbleProps) {
  return (
    <li className="flex gap-3 md:gap-4">
      <span
        aria-hidden
        className={cx(
          "inline-flex size-10 shrink-0 items-center justify-center rounded-full",
          role === "user" ? "bg-mint" : "border border-line-soft bg-cream",
        )}
      >
        {role === "user" ? (
          <UserRound className="size-5" strokeWidth={1.75} />
        ) : (
          <Logo withWordmark={false} className="scale-60" />
        )}
      </span>
      <div className="min-w-0 flex-1 space-y-4">
        <div className="rounded-panel border border-line/25 px-4 pb-2 pt-3 font-display">
          <span className="sr-only">{role === "user" ? "You" : "AdMuse"}: </span>
          {children}
          <When iso={createdAt} className="mt-1 block text-right font-display text-xs text-ink-muted" />
        </div>
        {below}
      </div>
    </li>
  );
}
