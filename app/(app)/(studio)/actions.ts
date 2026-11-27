"use server";

/**
 * The new-chat server actions (plan 06). Server actions are public endpoints: each
 * one checks the user first, validates its input, then scopes everything by userId.
 * `npm run check:auth` proves the first part.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { confirmUpload, signUpload, type SignedUpload } from "@/lib/cloudinary/uploads";
import { createChatWithPhoto } from "@/lib/data/chats";
import { PROMPT_MAX } from "@/lib/validation";

/**
 * Sign one photo upload for the caller. The server picks every parameter, including
 * the path under the caller's own folder; the browser only adds the file.
 */
export async function startUpload(): Promise<SignedUpload> {
  const userId = await requireUserId();
  return signUpload(userId);
}

const CreateChatInput = z.object({
  publicId: z.string().min(1).max(255),
  prompt: z.string().trim().min(1).max(PROMPT_MAX),
  idempotencyKey: z.uuid(),
});

const PROBLEMS = {
  not_found: "We couldn't find that photo. Choose it again.",
  invalid: "That photo can't be used. Use a JPG, PNG or WebP up to 10 MB.",
  unavailable: "Cloudinary didn't answer. Try again.",
  photo_in_use: "That photo is already in a chat. Choose it again.",
  account_deleted: "This account is being deleted.",
} as const;

/**
 * Generate on a new chat: confirm the photo with Cloudinary [network], then save the
 * chat, photo and prompt in one transaction [database], then open the chat.
 * The network call finishes before the transaction starts (invariant 5).
 * Returns an error to show, or redirects (a repeat press opens the same chat).
 */
export async function createChat(input: z.input<typeof CreateChatInput>): Promise<{ error: string }> {
  const userId = await requireUserId();
  const parsed = CreateChatInput.safeParse(input);
  if (!parsed.success) return { error: "Check the photo and the prompt, then try again." };
  const { publicId, prompt, idempotencyKey } = parsed.data;

  // Ask Cloudinary, not the browser: is this the caller's private photo, and what is it?
  const confirmed = await confirmUpload(userId, publicId);
  if (!confirmed.ok) return { error: PROBLEMS[confirmed.reason] };

  const saved = await createChatWithPhoto(userId, { photo: confirmed.photo, prompt, idempotencyKey });
  if (!saved.ok) return { error: PROBLEMS[saved.reason] };

  // Refresh the layout's data (sidebar, usage pill) before leaving (AGENTS.md gotcha).
  refresh();
  redirect(`/c/${saved.chatId}`);
}
