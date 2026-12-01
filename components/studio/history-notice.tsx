import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { FREE_HISTORY_DAYS } from "@/lib/plans";
import { StudioPanel } from "./studio-panel";

/**
 * A Free user's own chat, older than their history (plan 12). Not a 404: the chat is theirs
 * and nothing was deleted. Pro (`full_history`) opens it again.
 */
export function HistoryNotice() {
  return (
    <StudioPanel label="Older chat" innerClassName="flex flex-col items-center justify-center gap-4 text-center">
      <h1 className="font-display text-h2 font-bold uppercase tracking-display">
        This chat is older than {FREE_HISTORY_DAYS} days
      </h1>
      <p className="text-ink-muted">Pro keeps every chat. Nothing has been deleted.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/pricing" className={buttonStyles("action")}>
          Upgrade to Pro
          <ArrowRight aria-hidden className="size-4" strokeWidth={2} />
        </Link>
        <Link href="/" className={buttonStyles("secondary")}>
          <Plus aria-hidden className="size-4" strokeWidth={2} />
          New chat
        </Link>
      </div>
    </StudioPanel>
  );
}
