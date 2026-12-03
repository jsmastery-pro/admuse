/**
 * npm run check:delete (plan 13): prove account deletion removes everything, refuses
 * when it must, and finishes after a crash, against a throwaway Clerk user this script
 * creates. The seed account is never touched. No image generation is spent: the jobs are
 * failed in the database, and the files are tiny uploads made by this script.
 *
 * The principle under test: tombstone, then purge, then forget the identity. The "crash"
 * is a tombstone with nothing after it, exactly the state a server dying after step 1
 * leaves; a second run must finish the job.
 *
 * Plan 19: what goes is the person's Personal workspace. A team chat they wrote in stays
 * (their `User` row stays as a tombstone), and deletion is refused while they are a
 * team's only admin (a real Clerk organization this script creates and deletes).
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createClerkClient } from "@clerk/backend";
import { prisma } from "@/lib/prisma";
import { sdk } from "@/lib/cloudinary/client";
import { resultPublicId } from "@/lib/cloudinary/generation";
import { uploadFolder, type ConfirmedPhoto } from "@/lib/cloudinary/uploads";
import * as chats from "@/lib/data/chats";
import type { Caller } from "@/lib/data/types";
import { teamsWhereOnlyAdmin } from "@/lib/clerk/members";
import { tombstoneUser } from "@/lib/data/account";
import { fail } from "@/lib/jobs/transitions";
import { deleteAccountFor } from "@/lib/account/delete";

const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
/** A 1×1 PNG. */
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const NO_LIMIT = 1_000_000;

const me = (userId: string): Caller => ({ userId, workspaceId: userId, kind: "personal" });
const createChatWithPhoto = (userId: string, input: chats.NewChat) => chats.createChatWithPhoto(me(userId), input);
/** The Clerk steps with deletion of the identity swapped out, and no team check. */
const noClerk = { deleteIdentity: async () => {}, onlyAdminOf: async () => [] };

let failures = 0;
function report(ok: boolean, label: string, detail: string) {
  if (!ok) failures++;
  console.log(`${ok ? "✅" : "❌"} ${label} — ${detail}`);
}

async function uploadPhoto(userId: string): Promise<ConfirmedPhoto> {
  const publicId = `${uploadFolder(userId)}/${randomUUID()}`;
  const answer = await sdk().uploader.upload(PIXEL, { public_id: publicId, type: "authenticated", overwrite: false });
  return { publicId, cloudinaryAssetId: answer.asset_id, format: "png", bytes: answer.bytes, width: 1, height: 1 };
}

/** Does Cloudinary still hold this file (as this delivery type)? */
async function exists(publicId: string, type: "authenticated" | "upload"): Promise<boolean> {
  try {
    await sdk().api.resource(publicId, { type, resource_type: "image" });
    return true;
  } catch (error) {
    if ((error as { error?: { http_code?: number } }).error?.http_code === 404) return false;
    throw error;
  }
}

/** The person's Personal workspace and what's in it (its id is their user id, plan 19). */
async function rowCounts(userId: string) {
  const workspaceId = userId;
  const [workspaces, chats, messages, assets, generations, months] = await Promise.all([
    prisma.workspace.count({ where: { id: workspaceId } }),
    prisma.chat.count({ where: { workspaceId } }),
    prisma.message.count({ where: { workspaceId } }),
    prisma.asset.count({ where: { workspaceId } }),
    prisma.generation.count({ where: { workspaceId } }),
    prisma.usageMonth.count({ where: { workspaceId } }),
  ]);
  return { workspaces, chats, messages, assets, generations, months };
}

async function main() {
  const suffix = randomUUID().slice(0, 8);
  const user = await clerk.users.createUser({
    emailAddress: [`check-delete-${suffix}+clerk_test@example.com`],
    password: `Check-${randomUUID()}`,
    firstName: "Check",
    lastName: "Delete",
    skipPasswordChecks: true,
  });
  const userId = user.id;
  // A bystander with its own rows and file, which must survive.
  const bystander = `user_check_bystander_${suffix}`;
  // A team the user wrote in (database only): its chat must survive their deletion.
  const team = `org_check_delete_${suffix}`;
  let orgId: string | null = null;
  console.log(`Throwaway Clerk user ${userId}; bystander ${bystander}\n`);

  let bystanderPhoto: ConfirmedPhoto | null = null;
  try {
    // Fixture: a chat with 2 queued jobs, plus a stray result file left as `upload`
    // (a job whose rename failed), plus a photo uploaded and never sent.
    const photo = await uploadPhoto(userId);
    const unsent = await uploadPhoto(userId);
    const saved = await createChatWithPhoto(userId, {
      photo,
      prompt: "summer perfume ad",
      variations: 2,
      idempotencyKey: randomUUID(),
      limit: NO_LIMIT,
    });
    if (!saved.ok) throw new Error(`fixture chat refused: ${saved.reason}`);
    const stray = resultPublicId(saved.jobIds[0]);
    await sdk().uploader.upload(PIXEL, { public_id: stray, type: "upload", overwrite: false });

    bystanderPhoto = await uploadPhoto(bystander);
    const theirs = await createChatWithPhoto(bystander, {
      photo: bystanderPhoto,
      prompt: "bystander ad",
      variations: 2,
      idempotencyKey: randomUUID(),
      limit: NO_LIMIT,
    });
    if (!theirs.ok) throw new Error("bystander fixture refused");
    for (const id of theirs.jobIds) await fail(bystander, id, "check:delete fixture");

    const inTeam = await chats.createChatWithPhoto(
      { userId, workspaceId: team, kind: "team" },
      {
        photo: { publicId: `${uploadFolder(team)}/${randomUUID()}`, cloudinaryAssetId: `check-${randomUUID()}`, format: "png", bytes: 1, width: 1, height: 1 },
        prompt: "team ad",
        variations: 2,
        idempotencyKey: randomUUID(),
        limit: NO_LIMIT,
      },
    );
    if (!inTeam.ok) throw new Error("team fixture refused");
    for (const id of inTeam.jobIds) await fail(team, id, "check:delete fixture");

    // 0. The only admin of a real Clerk team is refused, and nothing changes.
    const org = await clerk.organizations.createOrganization({ name: `Check delete ${suffix}`, createdBy: userId });
    orgId = org.id;
    const onlyAdmin = await deleteAccountFor(userId, "free", { deleteIdentity: async () => {} });
    const afterOnlyAdmin = await prisma.user.findUnique({ where: { id: userId }, select: { deletedAt: true } });
    report(
      !onlyAdmin.ok && onlyAdmin.reason === "only_admin" && onlyAdmin.teams.includes(org.name) && afterOnlyAdmin?.deletedAt === null,
      "Refused while the only admin of a team, and not tombstoned",
      JSON.stringify(onlyAdmin),
    );
    await clerk.organizations.deleteOrganization(org.id);
    orgId = null;
    report((await teamsWhereOnlyAdmin(userId)).length === 0, "With the team gone, the team check passes", "no teams");

    // 1. Refusals change nothing.
    const pro = await deleteAccountFor(userId, "pro", noClerk);
    report(!pro.ok && pro.reason === "pro", "Refused on Pro", JSON.stringify(pro));
    const busy = await deleteAccountFor(userId, "free", noClerk);
    const afterBusy = await prisma.user.findUnique({ where: { id: userId }, select: { deletedAt: true } });
    report(
      !busy.ok && busy.reason === "jobs_running" && afterBusy?.deletedAt === null,
      "Refused while jobs are queued, and not tombstoned",
      JSON.stringify(busy),
    );

    // The jobs end (failed, refunded), as the runner's deadline would.
    for (const id of saved.jobIds) await fail(userId, id, "check:delete fixture");

    // 2. The crash: tombstone, then nothing.
    const tombstone = await tombstoneUser(userId);
    const refusedWrite = await createChatWithPhoto(userId, {
      photo: unsent,
      prompt: "after the tombstone",
      variations: 2,
      idempotencyKey: randomUUID(),
      limit: NO_LIMIT,
    });
    report(
      tombstone.ok && !refusedWrite.ok && refusedWrite.reason === "account_deleted",
      "After a crash at the tombstone, a Generate is refused",
      JSON.stringify(refusedWrite),
    );
    report(
      (await exists(photo.publicId, "authenticated")) && (await rowCounts(userId)).chats === 1,
      "…and nothing is deleted yet",
      "photo and chat still there",
    );

    // 3. Pressing Delete again finishes it (Clerk deletion through the backend SDK).
    const done = await deleteAccountFor(userId, "free", {
      deleteIdentity: async (id) => {
        await clerk.users.deleteUser(id);
      },
    });
    report(done.ok, "The second press finishes", JSON.stringify(done));

    const gone = await Promise.all([
      exists(photo.publicId, "authenticated"),
      exists(unsent.publicId, "authenticated"),
      exists(stray, "upload"),
    ]);
    report(gone.every((x) => !x), "Cloudinary: sent photo, unsent photo and stray result are 404", JSON.stringify(gone));
    const counts = await rowCounts(userId);
    report(Object.values(counts).every((n) => n === 0), "Database: no Personal workspace or rows left", JSON.stringify(counts));
    const tombstone2 = await prisma.user.findUnique({ where: { id: userId }, select: { deletedAt: true } });
    const teamChat = await prisma.chat.findUnique({ where: { id: inTeam.chatId }, select: { userId: true, _count: { select: { messages: true } } } });
    report(
      tombstone2?.deletedAt != null && teamChat?.userId === userId && teamChat._count.messages === 1,
      "The team chat they wrote stays, pointing at their tombstone",
      JSON.stringify({ tombstoned: tombstone2?.deletedAt != null, teamChat }),
    );
    const clerkGone = await clerk.users.getUser(userId).then(
      () => false,
      (error: { status?: number }) => error.status === 404,
    );
    report(clerkGone, "Clerk: the user is 404", String(clerkGone));

    // 4. A repeat after success is harmless (a double click on Delete).
    const again = await deleteAccountFor(userId, "free", {
      onlyAdminOf: async () => [],
      deleteIdentity: async (id) => {
        await clerk.users.deleteUser(id).catch((error: { status?: number }) => {
          if (error.status !== 404) throw error;
        });
      },
    });
    report(again.ok && (await rowCounts(userId)).workspaces === 0, "Deleting again is a no-op that succeeds", JSON.stringify(again));

    // 5. The bystander is untouched.
    const theirCounts = await rowCounts(bystander);
    report(
      theirCounts.chats === 1 && theirCounts.generations === 2 && (await exists(bystanderPhoto.publicId, "authenticated")),
      "Another user's rows and photo are untouched",
      JSON.stringify(theirCounts),
    );
  } finally {
    // Clean up whatever is left (also after a failure part-way).
    if (orgId) await clerk.organizations.deleteOrganization(orgId).catch(() => {});
    await clerk.users.deleteUser(userId).catch(() => {});
    await prisma.workspace.deleteMany({ where: { id: { in: [userId, bystander, team] } } });
    await prisma.user.deleteMany({ where: { id: { in: [userId, bystander] } } });
    await sdk().api.delete_resources_by_prefix(`${uploadFolder(userId)}/`, { type: "authenticated" }).catch(() => {});
    if (bystanderPhoto) await sdk().api.delete_resources([bystanderPhoto.publicId], { type: "authenticated" }).catch(() => {});
  }

  console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
