import Link from "next/link";
import { ImageIcon } from "lucide-react";
import { ImageTile } from "@/components/ui/image-tile";
import { focusRing } from "@/components/ui/styles";
import { cx } from "@/lib/cx";
import type { ChatSummary } from "@/lib/data/types";
import { When } from "./when";

/** One saved chat in the sidebar: thumbnail, title, last activity. */
export function ChatListItem({ chat, active }: { chat: ChatSummary; active: boolean }) {
  return (
    <Link
      href={`/c/${chat.id}`}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex items-center gap-3 rounded-tile p-2 transition",
        active ? "bg-mint" : "hover:bg-sand",
        focusRing,
      )}
    >
      {chat.thumbnail ? (
        <ImageTile src={chat.thumbnail.url} alt="" sizes="64px" className="size-16 shrink-0" />
      ) : (
        <span className="inline-flex size-16 shrink-0 items-center justify-center rounded-tile bg-sand">
          <ImageIcon aria-hidden className="size-6 text-ink-muted" strokeWidth={1.5} />
        </span>
      )}
      <span className="min-w-0">
        <span className="block truncate font-medium">{chat.title}</span>
        <When iso={chat.updatedAt} className="block font-display text-sm text-ink-muted" />
      </span>
    </Link>
  );
}
