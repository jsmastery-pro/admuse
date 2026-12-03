import Image from "next/image";
import { UserRound } from "lucide-react";
import { Logo } from "@/components/ui/logo";
import { cx } from "@/lib/cx";
import { When } from "./when";

type MessageBubbleProps = {
  role: "user" | "assistant";
  createdAt: string;
  /** Team chats (plan 19): who sent this prompt, shown above it. Absent in Personal ("You"). */
  author?: { name: string; imageUrl: string | null };
  /** Things under the bubble, in the same column (e.g. the ad tiles). */
  below?: React.ReactNode;
  children: React.ReactNode;
};

/**
 * One turn of the conversation: a round avatar and a bordered bubble with its time.
 * In a team chat a prompt shows its sender's photo and name (plan 19).
 */
export function MessageBubble({ role, createdAt, author, below, children }: MessageBubbleProps) {
  return (
    <li className="flex gap-3 md:gap-4">
      <span
        aria-hidden
        className={cx(
          "relative inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full",
          role === "user" ? "bg-mint" : "border border-line-soft bg-cream",
        )}
      >
        {author?.imageUrl ? (
          <Image src={author.imageUrl} alt="" fill sizes="40px" className="object-cover" />
        ) : role === "user" ? (
          <UserRound className="size-5" strokeWidth={1.75} />
        ) : (
          <Logo withWordmark={false} className="scale-60" />
        )}
      </span>
      <div className="min-w-0 flex-1 space-y-4">
        <div className="rounded-panel border border-line/25 px-4 pb-2 pt-3 font-display">
          {author ? (
            <p className="mb-1 text-xs font-medium uppercase tracking-label text-ink-muted">
              {author.name}
              <span className="sr-only">: </span>
            </p>
          ) : (
            <span className="sr-only">{role === "user" ? "You" : "AdMuse"}: </span>
          )}
          {children}
          <When iso={createdAt} className="mt-1 block text-right font-display text-xs text-ink-muted" />
        </div>
        {below}
      </div>
    </li>
  );
}
