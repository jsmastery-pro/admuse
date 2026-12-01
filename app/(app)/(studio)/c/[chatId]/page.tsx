import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ChatStudio } from "@/components/studio/chat-studio";
import { HistoryNotice } from "@/components/studio/history-notice";
import { historySince } from "@/lib/entitlements";
import { getEntitlements, requireUserId } from "@/lib/auth";
import { getChat } from "@/lib/data/chats";
import { getUsage } from "@/lib/data/usage";

/** A saved chat. Someone else's chat and a missing one both end in the same 404. */
export default async function ChatPage({ params }: PageProps<"/c/[chatId]">) {
  const userId = await requireUserId();
  const { chatId } = await params;
  const entitlements = await getEntitlements();
  const [chat, usage] = await Promise.all([getChat(userId, chatId), getUsage(userId, entitlements)]);
  if (!chat) notFound();

  // Free keeps 30 days of chats (plan 12): an older one is still theirs, so not a 404.
  await connection();
  const since = historySince(entitlements, new Date());
  if (since && new Date(chat.updatedAt) < since) return <HistoryNotice />;

  // key: a different chat starts with fresh selection, format and prompt.
  return <ChatStudio key={chat.id} chat={chat} usage={usage} />;
}
