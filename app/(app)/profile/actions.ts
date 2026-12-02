"use server";

/**
 * Account deletion (plan 13), the one profile action. A server action is a public
 * endpoint: it checks the user first, validates input, and only ever acts on the caller.
 * The steps and their order live in `lib/account/delete.ts`.
 */
import { z } from "zod";
import { getEntitlements, requireUserId } from "@/lib/auth";
import { deleteAccountFor } from "@/lib/account/delete";

const DeleteInput = z.object({ confirm: z.literal("DELETE") });

const PROBLEMS = {
  pro: "Your Pro plan is active. Cancel it in Manage Plan first; you can delete your account once it ends.",
  jobs_running: "Some ads are still being made. Wait for them to finish, then try again.",
  files: "Couldn't delete your images. Your account is locked for deletion; press Delete again to finish.",
  clerk: "Your chats and images are deleted, but your sign-in couldn't be removed. Press Delete again.",
} as const;

export async function deleteAccount(input: z.input<typeof DeleteInput>): Promise<{ ok: true } | { error: string }> {
  const userId = await requireUserId();
  if (!DeleteInput.safeParse(input).success) return { error: "Type DELETE to confirm." };
  const result = await deleteAccountFor(userId, (await getEntitlements()).plan);
  return result.ok ? { ok: true } : { error: PROBLEMS[result.reason] };
}
