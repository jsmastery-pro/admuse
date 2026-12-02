/**
 * Account deletion (plan 13): data-model §6 run by our own button instead of a webhook.
 *
 *   tombstone [transaction] → delete files [network] → delete rows [transaction] → delete the Clerk user [network]
 *
 * Principle: tombstone, then purge, then forget the identity. Each step is safe to repeat,
 * and the identity goes last, so if anything fails the user is still signed in, is refused
 * any new paid work, and pressing Delete again finishes the job.
 *
 * The caller has already checked the session (`requireUserId()`); this module never
 * decides who the user is. `npm run check:delete` runs it against a throwaway user.
 */
import { clerkClient } from "@clerk/nextjs/server";
import { deleteUserFiles } from "@/lib/cloudinary/delete";
import { listUserFiles, purgeUser, tombstoneUser } from "@/lib/data/account";
import { withTimeout } from "@/lib/timeout";

const CLERK_TIMEOUT_MS = 10_000;

export type DeletionResult =
  | { ok: true; files: number }
  /** pro: a paying account; jobs_running: wait; files / clerk: a step failed, press again. */
  | { ok: false; reason: "pro" | "jobs_running" | "files" | "clerk" };

export async function deleteAccountFor(
  userId: string,
  plan: "free" | "pro",
  deleteIdentity: (userId: string) => Promise<void> = deleteClerkUser,
): Promise<DeletionResult> {
  // Clerk doesn't document what deleting a paying user does to the subscription: never do it.
  if (plan === "pro") return { ok: false, reason: "pro" };

  const tombstone = await tombstoneUser(userId);
  if (!tombstone.ok) return { ok: false, reason: tombstone.reason };

  let files = 0;
  try {
    const { generationIds, assetPublicIds } = await listUserFiles(userId);
    files = await deleteUserFiles(userId, generationIds, assetPublicIds);
  } catch (error) {
    console.error(`[account] ${userId}: file deletion failed`, error instanceof Error ? error.message : error);
    return { ok: false, reason: "files" };
  }

  await purgeUser(userId);

  try {
    await deleteIdentity(userId);
  } catch (error) {
    console.error(`[account] ${userId}: Clerk deletion failed`, error instanceof Error ? error.message : error);
    return { ok: false, reason: "clerk" };
  }
  console.info(`[account] ${userId}: deleted (${files} files)`);
  return { ok: true, files };
}

/** Delete the Clerk user; already gone (404) counts as done. */
export async function deleteClerkUser(userId: string): Promise<void> {
  try {
    const client = await clerkClient();
    await withTimeout(client.users.deleteUser(userId), CLERK_TIMEOUT_MS, "Clerk deleteUser");
  } catch (error) {
    if ((error as { status?: number } | null)?.status === 404) return;
    throw error;
  }
}
