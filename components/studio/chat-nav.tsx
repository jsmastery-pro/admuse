"use client";

import { usePathname } from "next/navigation";
import type { ChatSummary } from "@/lib/data/types";
import { ChatListItem } from "./chat-list-item";

/** The list of saved chats, with the open one highlighted. */
export function ChatNav({ chats }: { chats: ChatSummary[] }) {
  const pathname = usePathname();

  if (chats.length === 0) {
    return <p className="px-2 py-4 text-sm text-ink-muted">No chats yet. Start one with New chat.</p>;
  }

  return (
    <ul className="divide-y divide-line-soft">
      {chats.map((chat) => (
        <li key={chat.id} className="py-1">
          <ChatListItem chat={chat} active={pathname === `/c/${chat.id}`} />
        </li>
      ))}
    </ul>
  );
}
