/**
 * npm run try:prompt -- "<the user's words>" [--photo perfume|sneaker|headphones|skincare|coffee] [--yes]
 * (plan 08): see what our ad direction makes of a prompt, through the app's real path.
 *
 *   1. Asks first: this spends 2 real Image Generation runs.
 *   2. Uploads a stock product photo (Unsplash, free licence, a placeholder) as a private
 *      upload of SEED_USER_ID at `users/<id>/uploads/<uuid>`, then `confirmUpload` reads it
 *      back with the Admin API, exactly as Generate does.
 *   3. `createChatWithPhoto` saves the chat and 2 queued jobs, each with its direction and
 *      the full prompt (the same transaction as the app), then `runJobs` runs them.
 *   4. Prints the chat's URL and, for each job, its status, direction and saved prompt.
 *      The runner logs the model Cloudinary picked and the credits it reported.
 *
 * Nothing is deleted: the chat is there to look at in the studio. Delete it in Prisma
 * Studio (and its files in Cloudinary) when you're done.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { describe, sdk, withTimeout } from "@/lib/cloudinary/client";
import { confirmUpload, uploadFolder } from "@/lib/cloudinary/uploads";
import { createChatWithPhoto } from "@/lib/data/chats";
import { PLACEHOLDER_PRODUCTS } from "@/lib/data/placeholders";
import { runJobs } from "@/lib/jobs/run";
import { prisma } from "@/lib/prisma";
import { PROMPT_MAX } from "@/lib/validation";
import { PLANS } from "@/lib/plans";

const PHOTOS = ["perfume", "sneaker", "headphones", "skincare", "coffee"] as const;
type PhotoName = (typeof PHOTOS)[number];
const VARIATIONS = 2;
const UPLOAD_TIMEOUT_MS = 30_000;

function argument(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function ask(words: string, photo: PhotoName): Promise<boolean> {
  if (process.argv.includes("--yes")) return true;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(
    `Spend ${VARIATIONS} real Image Generation runs on "${words}" with the ${photo} photo? Type yes to continue: `,
  );
  rl.close();
  return answer.trim().toLowerCase() === "yes";
}

async function main() {
  const userId = process.env.SEED_USER_ID;
  if (!userId) throw new Error("Set SEED_USER_ID in .env: the chat is saved to that account.");
  const words = process.argv.slice(2).find((arg, i, all) => !arg.startsWith("--") && all[i - 1] !== "--photo");
  if (!words?.trim() || words.trim().length > PROMPT_MAX) throw new Error(`Give the prompt as the first argument (1 to ${PROMPT_MAX} characters).`);
  const photo = (argument("--photo") ?? "perfume") as PhotoName;
  if (!PHOTOS.includes(photo)) throw new Error(`--photo must be one of ${PHOTOS.join(", ")}`);

  if (!(await ask(words, photo))) {
    console.log("Nothing spent.");
    return;
  }

  // Placeholder product photo (Unsplash). `fm=jpg` so the upload passes the JPG/PNG/WebP rule.
  const source = `https://images.unsplash.com/photo-${PLACEHOLDER_PRODUCTS[photo].unsplashId}?w=1200&q=85&fm=jpg`;
  const publicId = `${uploadFolder(userId)}/${randomUUID()}`;
  await withTimeout(
    sdk().uploader.upload(source, { public_id: publicId, type: "authenticated", overwrite: false, resource_type: "image" }),
    UPLOAD_TIMEOUT_MS,
    "upload stock photo",
  );
  const confirmed = await confirmUpload(userId, publicId);
  if (!confirmed.ok) throw new Error(`confirmUpload: ${confirmed.reason}`);
  console.log(`Uploaded ${photo} → ${publicId} (${confirmed.photo.width}×${confirmed.photo.height})`);

  // Plan 19: saved to the seed account's Personal workspace (its id is the user's id).
  const saved = await createChatWithPhoto({ userId, workspaceId: userId, kind: "personal" }, {
    photo: confirmed.photo,
    prompt: words,
    variations: VARIATIONS,
    idempotencyKey: randomUUID(),
    // Charged to the seed account like a press in the app (plan 12). A script has no Clerk
    // session to read the plan from, so it uses Free's limit: never more than the app allows.
    limit: PLANS.free.generationsPerMonth,
  });
  if (!saved.ok) throw new Error(`createChatWithPhoto: ${saved.reason}`);

  const began = Date.now();
  await runJobs(userId, saved.jobIds);
  console.log(`\nFinished in ${Math.round((Date.now() - began) / 1000)} s. Open http://localhost:3000/c/${saved.chatId}\n`);

  const jobs = await prisma.generation.findMany({
    where: { userId, chatId: saved.chatId },
    orderBy: { idempotencyKey: "asc" },
    select: { id: true, status: true, error: true, direction: true, prompt: true },
  });
  for (const job of jobs) {
    console.log(`── ${job.direction} · ${job.status}${job.error ? ` (${job.error})` : ""} · generations/${job.id}`);
    console.log(`${job.prompt}\n`);
  }
  process.exitCode = jobs.every((job) => job.status === "succeeded") ? 0 : 1;
}

main()
  .catch((error) => {
    console.error(describe(error));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
