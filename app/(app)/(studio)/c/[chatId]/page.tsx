import { notFound } from "next/navigation";
import { ChatStudio } from "@/components/studio/chat-studio";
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

  // key: a different chat starts with fresh selection, format and prompt.
  return <ChatStudio key={chat.id} chat={chat} usage={usage} />;
}
