/**
 * Chat reads from Postgres. Every function takes `userId` and only returns that
 * user's data (invariant 1): someone else's chat, a missing chat and a malformed
 * id all come back as null, so the page shows the same 404 for each.
 *
 * Ownership is the first filter of every query (`where: { userId }`). Messages,
 * generations and assets are reached through the chat, and the database's
 * composite "same chat" keys guarantee they share its `userId`.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type { MessageAction } from "@/lib/generated/prisma/client";
import type { Ad, Chat, ChatSummary, Message } from "./types";
import { altFor, toFormats, toProductPhoto } from "./images";

/** The user's chats, newest first. Uses the index `Chat(userId, updatedAt DESC)`. */
export async function listChats(userId: string): Promise<ChatSummary[]> {
  const chats = await prisma.chat.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      updatedAt: true,
      // The thumbnail is derived: the chat's first upload.
      assets: { where: { kind: "upload" }, orderBy: { createdAt: "asc" }, take: 1, select: { publicId: true } },
    },
  });

  return chats.map((chat) => ({
    id: chat.id,
    title: chat.title,
    updatedAt: chat.updatedAt.toISOString(),
    thumbnail: chat.assets[0] ? toProductPhoto(chat.assets[0]) : null,
  }));
}

/** Chat ids are uuids. Anything else can't exist, so it never reaches Postgres (invariant 9). */
const ChatId = z.uuid();

/** One chat with its messages, or null if it doesn't exist or isn't this user's. */
export async function getChat(userId: string, chatId: string): Promise<Chat | null> {
  const id = ChatId.safeParse(chatId);
  if (!id.success) return null;

  const chat = await prisma.chat.findFirst({
    where: { id: id.data, userId },
    select: {
      id: true,
      title: true,
      selectedAsset: { select: { generationId: true } },
      messages: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          action: true,
          text: true,
          createdAt: true,
          photoAsset: { select: { publicId: true } },
          sourceAsset: { select: { generationId: true } },
          generations: {
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            select: { id: true, status: true, createdAt: true, result: { select: { publicId: true } } },
          },
        },
      },
    },
  });
  if (!chat) return null;

  const messages: Message[] = chat.messages.flatMap((message): Message[] => {
    const user: Message = {
      id: message.id,
      role: "user",
      createdAt: message.createdAt.toISOString(),
      text: message.text ?? ACTION_LABELS[message.action],
      photo: message.photoAsset ? toProductPhoto(message.photoAsset) : null,
      // An ad's id is its Generation id, so "Edit of ad 1" points at the job that made the source.
      editOfAdId: message.sourceAsset?.generationId ?? null,
    };
    if (message.generations.length === 0) return [user];

    // No language model: the assistant's reply is derived from this message's jobs, never stored.
    const ads: Ad[] = message.generations.map((job) => ({
      id: job.id,
      status: job.status,
      alt: altFor(job.result),
      formats: job.status === "succeeded" && job.result ? toFormats(job.result, `admuse-${job.id.slice(0, 8)}`) : null,
    }));
    const reply: Message = {
      id: `${message.id}:reply`,
      role: "assistant",
      createdAt: message.generations[0].createdAt.toISOString(),
      ads,
    };
    return [user, reply];
  });

  return {
    id: chat.id,
    title: chat.title,
    selectedAdId: chat.selectedAsset?.generationId ?? null,
    messages,
  };
}

/** What a pill message without typed text says in the conversation. */
const ACTION_LABELS: Record<MessageAction, string> = {
  generate: "Generate",
  edit: "Edit",
  background: "Background",
  remove: "Remove",
};
