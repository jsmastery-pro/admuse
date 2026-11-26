/**
 * Chat reads. Every function takes `userId` and only returns that user's data
 * (invariant 1): someone else's chat and a missing chat both come back as null.
 *
 * SAMPLE: reads the in-memory store. When the database arrives, these bodies
 * become Prisma queries with the same signatures and return types.
 */
import type { Chat, ChatSummary } from "./types";
import { pause, sampleChats, UNREACHABLE_CHAT_ID } from "./sample/store";

/** The user's chats, newest first. */
export async function listChats(userId: string): Promise<ChatSummary[]> {
  await pause();
  return sampleChats(new Date(), userId)
    .filter((chat) => chat.ownerId === userId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((chat) => ({
      id: chat.id,
      title: chat.title,
      updatedAt: chat.updatedAt,
      thumbnail: firstPhoto(chat),
    }));
}

/** One chat with its messages, or null if it doesn't exist or isn't this user's. */
export async function getChat(userId: string, chatId: string): Promise<Chat | null> {
  await pause();
  if (chatId === UNREACHABLE_CHAT_ID) throw new Error("Sample data: the database is unreachable.");

  const chat = sampleChats(new Date(), userId).find((c) => c.id === chatId && c.ownerId === userId);
  if (!chat) return null;
  return { id: chat.id, title: chat.title, selectedAdId: chat.selectedAdId, messages: chat.messages };
}

function firstPhoto(chat: Chat) {
  for (const message of chat.messages) {
    if (message.role === "user" && message.photo) return message.photo;
  }
  return null;
}
