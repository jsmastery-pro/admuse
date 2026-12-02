"use server";

/**
 * Account deletion (plan 13), the one profile action. A server action is a public
 * endpoint: it checks the user first, validates input, and only ever acts on the caller.
 *
 * Order (data-model §6, run by our button instead of a webhook; plan 13 Decisions):
 * tombstone [transaction] → delete files [network] → delete rows [transaction] →
 * delete the Clerk user [network]. Each step is safe to repeat, and the identity goes
 * last, so if anything fails the user is still signed in and pressing Delete finishes it.
 */
import { clerkClient } from "@clerk/nextjs/server";
import { z } from "zod";
import { getEntitlements, requireUserId } from "@/lib/auth";
import { deleteUserFiles } from "@/lib/cloudinary/delete";
import { listUserFiles, purgeUser, tombstoneUser } from "@/lib/data/account";
import { withTimeout } from "@/lib/timeout";

const DeleteInput = z.object({ confirm: z.literal("DELETE") });

const CLERK_TIMEOUT_MS = 10_000;

export async function deleteAccount(input: z.input<typeof DeleteInput>): Promise<{ ok: true } | { error: string }> {
  const userId = await requireUserId();
  if (!DeleteInput.safeParse(input).success) return { error: "Type DELETE to confirm." };

  // A paying account is never deleted: Clerk doesn't document what happens to its subscription.
  if ((await getEntitlements()).plan === "pro") {
    return { error: "Your Pro plan is active. Cancel it in Manage Plan first; you can delete your account once it ends." };
  }

  const tombstone = await tombstoneUser(userId);
  if (!tombstone.ok) return { error: "Some ads are still being made. Wait for them to finish, then try again." };

  try {
    const { generationIds, assetPublicIds } = await listUserFiles(userId);
    const deleted = await deleteUserFiles(userId, generationIds, assetPublicIds);
    console.info(`[account] ${userId}: deleted ${deleted} Cloudinary files`);
  } catch (error) {
    console.error(`[account] ${userId}: file deletion failed`, error instanceof Error ? error.message : error);
    return { error: "Couldn't delete your images. Your account is locked for deletion; press Delete again to finish." };
  }

  await purgeUser(userId);

  try {
    const client = await clerkClient();
    await withTimeout(client.users.deleteUser(userId), CLERK_TIMEOUT_MS, "Clerk deleteUser");
  } catch (error) {
    // Already gone counts as done (a retry after the first attempt reached Clerk).
    if ((error as { status?: number } | null)?.status !== 404) {
      console.error(`[account] ${userId}: Clerk deletion failed`, error instanceof Error ? error.message : error);
      return { error: "Your chats and images are deleted, but your sign-in couldn't be removed. Press Delete again." };
    }
  }
  return { ok: true };
}
