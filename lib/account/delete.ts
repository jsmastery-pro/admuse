/**
 * Account deletion (plan 13): data-model §6 run by our own button instead of a webhook.
 *
 *   checks → tombstone [transaction] → delete files [network] → delete rows [transaction] → delete the Clerk user [network]
 *
 * Principle: tombstone, then purge, then forget the identity. Each step is safe to repeat,
 * and the identity goes last, so if anything fails the user is still signed in, is refused
 * any new paid work, and pressing Delete again finishes the job.
 *
 * Plan 19: the rows and files deleted are the person's Personal workspace. Teams keep what
 * they made in them (the `User` row stays as a tombstone), and Clerk removes their
 * memberships with the user. Refused while they are a team's only admin.
 *
 * The caller has already checked the session (`requireUserId()`); this module never
 * decides who the user is. `npm run check:delete` runs it against a throwaway user.
 */
import { clerkClient } from "@clerk/nextjs/server";
import { deleteWorkspaceFiles } from "@/lib/cloudinary/delete";
import { teamsWhereOnlyAdmin } from "@/lib/clerk/members";
import { listWorkspaceFiles, purgePersonalWorkspace, tombstoneUser } from "@/lib/data/account";
import { withTimeout } from "@/lib/timeout";

const CLERK_TIMEOUT_MS = 10_000;

export type DeletionResult =
  | { ok: true; files: number }
  /**
   * pro: a paying account; only_admin: the only admin of `teams`; jobs_running: wait;
   * team_check: Clerk didn't answer before anything changed; files / clerk: a step failed, press again.
   */
  | { ok: false; reason: "pro" | "jobs_running" | "team_check" | "files" | "clerk" }
  | { ok: false; reason: "only_admin"; teams: string[] };

/** The steps that talk to Clerk, replaceable in `check:delete`. */
export type ClerkSteps = {
  deleteIdentity: (userId: string) => Promise<void>;
  onlyAdminOf: (userId: string) => Promise<string[]>;
};

const CLERK_STEPS: ClerkSteps = { deleteIdentity: deleteClerkUser, onlyAdminOf: teamsWhereOnlyAdmin };

export async function deleteAccountFor(
  userId: string,
  plan: "free" | "pro",
  steps: Partial<ClerkSteps> = {},
): Promise<DeletionResult> {
  const { deleteIdentity, onlyAdminOf } = { ...CLERK_STEPS, ...steps };
  // Clerk doesn't document what deleting a paying user does to the subscription: never do it.
  if (plan === "pro") return { ok: false, reason: "pro" };

  // A team whose only admin disappears can't manage its members or its plan (plan 19).
  let teams: string[];
  try {
    teams = await onlyAdminOf(userId);
  } catch (error) {
    console.error(`[account] ${userId}: team check failed`, error instanceof Error ? error.message : error);
    return { ok: false, reason: "team_check" };
  }
  if (teams.length > 0) return { ok: false, reason: "only_admin", teams };

  const tombstone = await tombstoneUser(userId);
  if (!tombstone.ok) return { ok: false, reason: tombstone.reason };

  let files = 0;
  try {
    // The Personal workspace's id is the user's id (plan 19).
    const { generationIds, assetPublicIds } = await listWorkspaceFiles(userId);
    files = await deleteWorkspaceFiles(userId, generationIds, assetPublicIds);
  } catch (error) {
    console.error(`[account] ${userId}: file deletion failed`, error instanceof Error ? error.message : error);
    return { ok: false, reason: "files" };
  }

  await purgePersonalWorkspace(userId);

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
