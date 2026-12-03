import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ChatStudio } from "@/components/studio/chat-studio";
import { HistoryNotice } from "@/components/studio/history-notice";
import { historySince } from "@/lib/entitlements";
import { getEntitlements, requireWorkspace } from "@/lib/auth";
import { teamMembers } from "@/lib/clerk/members";
import { getChat } from "@/lib/data/chats";
import type { Chat } from "@/lib/data/types";
import { getUsage } from "@/lib/data/usage";

/**
 * A saved chat in the active workspace (plan 19). Another workspace's chat and a missing
 * one both end in the same 404, including a team chat opened while in Personal.
 */
export default async function ChatPage({ params }: PageProps<"/c/[chatId]">) {
  const { workspaceId, kind } = await requireWorkspace();
  const { chatId } = await params;
  const entitlements = await getEntitlements();
  const [found, usage] = await Promise.all([getChat(workspaceId, chatId), getUsage(workspaceId, entitlements)]);
  if (!found) notFound();
  const chat = kind === "team" ? await withAuthors(found, workspaceId) : found;

  // Free keeps 30 days of chats (plan 12): an older one is still theirs, so not a 404.
  await connection();
  const since = historySince(entitlements, new Date());
  if (since && new Date(chat.updatedAt) < since) return <HistoryNotice />;

  // key: a different chat starts with fresh selection, format and prompt.
  return <ChatStudio key={chat.id} chat={chat} usage={usage} />;
}

/**
 * In a team chat, each prompt shows who sent it (plan 19): names come from Clerk per request,
 * never from our database. Someone no longer in the team shows as a former member.
 */
async function withAuthors(chat: Chat, orgId: string): Promise<Chat> {
  const members = await teamMembers(orgId);
  const known = members.size > 0;
  return {
    ...chat,
    messages: chat.messages.map((message) => {
      if (message.role !== "user") return message;
      const member = members.get(message.authorId);
      const author = member ?? { name: known ? "Former member" : "Teammate", imageUrl: null };
      return { ...message, author };
    }),
  };
}
