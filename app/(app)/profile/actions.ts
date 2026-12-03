"use server";

/**
 * Account deletion (plan 13), the one profile action. A server action is a public
 * endpoint: it checks the user first, validates input, and only ever acts on the caller.
 * The steps and their order live in `lib/account/delete.ts`.
 */
import { z } from "zod";
import { getPersonalEntitlements, requireUserId } from "@/lib/auth";
import { deleteAccountFor } from "@/lib/account/delete";

const DeleteInput = z.object({ confirm: z.literal("DELETE") });

const PROBLEMS = {
  pro: "Your Pro plan is active. Cancel it in Manage Plan first; you can delete your account once it ends.",
  jobs_running: "Some ads are still being made. Wait for them to finish, then try again.",
  team_check: "Couldn't check your teams. Nothing was deleted; try again.",
  files: "Couldn't delete your images. Your account is locked for deletion; press Delete again to finish.",
  clerk: "Your chats and images are deleted, but your sign-in couldn't be removed. Press Delete again.",
} as const;

export async function deleteAccount(input: z.input<typeof DeleteInput>): Promise<{ ok: true } | { error: string }> {
  const userId = await requireUserId();
  if (!DeleteInput.safeParse(input).success) return { error: "Type DELETE to confirm." };
  // The person's own plan, whichever workspace is active (plan 19).
  const plan = (await getPersonalEntitlements()).plan === "pro" ? "pro" : "free";
  const result = await deleteAccountFor(userId, plan);
  if (result.ok) return { ok: true };
  if (result.reason === "only_admin") {
    const teams = result.teams.join(", ");
    return { error: `You're the only admin of ${teams}. Make someone else an admin in the team's settings first.` };
  }
  return { error: PROBLEMS[result.reason] };
}
