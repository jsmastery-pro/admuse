"use server";

/**
 * The new-chat server actions (plan 06). Server actions are public endpoints: each
 * one checks the user first, validates its input, then scopes everything by userId.
 * `npm run check:auth` proves the first part.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { confirmUpload, signUpload, type SignedUpload } from "@/lib/cloudinary/uploads";
import { createChatWithPhoto } from "@/lib/data/chats";
import { FREE_PLAN_PLACEHOLDER } from "@/lib/data/usage";
import { runJobs } from "@/lib/jobs/run";
import { PROMPT_MAX } from "@/lib/validation";
import { cleanBrief } from "@/lib/actions/ad-direction";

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
  // Words that tidy to nothing ("...") can't brief an ad (plan 08, lib/actions/ad-direction.ts).
  prompt: z.string().trim().min(1).max(PROMPT_MAX).refine((words) => cleanBrief(words).length > 0),
  variations: z.union([z.literal(2), z.literal(4)]),
  idempotencyKey: z.uuid(),
});

const PROBLEMS = {
  not_found: "We couldn't find that photo. Choose it again.",
  invalid: "That photo can't be used. Use a JPG, PNG or WebP up to 10 MB.",
  unavailable: "Cloudinary didn't answer. Try again.",
  photo_in_use: "That photo is already in a chat. Choose it again.",
  account_deleted: "This account is being deleted.",
  too_many: "Your plan makes up to 2 ads at a time.",
} as const;

/**
 * Generate on a new chat: confirm the photo with Cloudinary [network], then save the
 * chat, photo, prompt and queued jobs in one transaction [database], then open the chat
 * and run the jobs in `after()` [network, once the response is sent] (plan 07).
 * No network call overlaps the transaction (invariant 5).
 * Returns an error to show, or redirects (a repeat press opens the same chat and
 * re-kicks any of its jobs still queued; claiming is a compare-and-set, so that's safe).
 */
export async function createChat(input: z.input<typeof CreateChatInput>): Promise<{ error: string }> {
  const userId = await requireUserId();
  const parsed = CreateChatInput.safeParse(input);
  if (!parsed.success) return { error: "Check the photo and the prompt, then try again." };
  const { publicId, prompt, variations, idempotencyKey } = parsed.data;
  // PLACEHOLDER plan limit until lib/entitlements.ts reads Clerk Billing.
  if (variations > FREE_PLAN_PLACEHOLDER.maxVariations) return { error: PROBLEMS.too_many };

  // Ask Cloudinary, not the browser: is this the caller's private photo, and what is it?
  const confirmed = await confirmUpload(userId, publicId);
  if (!confirmed.ok) return { error: PROBLEMS[confirmed.reason] };

  const saved = await createChatWithPhoto(userId, { photo: confirmed.photo, prompt, variations, idempotencyKey });
  if (!saved.ok) return { error: PROBLEMS[saved.reason] };

  // After the response (even though it ends in a redirect): the transaction has committed.
  const { jobIds } = saved;
  if (jobIds.length > 0) after(() => runJobs(userId, jobIds));

  // Refresh the layout's data (sidebar, usage pill) before leaving (AGENTS.md gotcha).
  refresh();
  redirect(`/c/${saved.chatId}`);
}
