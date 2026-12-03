/**
 * npm run check:provider (plan 07): run the real job runner against the real Cloudinary
 * account, as a throwaway user whose rows are deleted at the end.
 *
 *   1. A refused start (free): a job whose photo has an `asset_id` Cloudinary doesn't know.
 *      Expect: the job fails with "refused: …", no task id, nothing billed.
 *      Then (plan 09, free) Background and Remove on a version whose file Cloudinary doesn't
 *      have, through the real `queueEdit` and `runJob`: refused by the effect URL, no file.
 *   2. One real generation (asks first; `--yes` skips the question): a product photo is
 *      uploaded as a private check image, then `runJob` starts, checks, renames and
 *      completes it. Expect: succeeded, a private result at `generations/<id>`, an unsigned
 *      URL refused (401) and a signed one served (200). Spends 1 generation.
 *   2'. With `--edit` instead (plan 09): one real Edit. A product photo is uploaded and
 *      recorded as a finished ad, then the real `queueEdit` and `runJob` edit it.
 *      Expect: succeeded, a task id, a private result whose parent is that ad. Spends 1 generation.
 *   2''. With `--fill` instead (plan 10): one real 16:9 fill of a finished ad, through the real
 *      `queueFill` and `runJob`. Expect: succeeded, a private 1920×1080 child of the ad at
 *      `generations/<id>`, its signed 16:9 rendition (with a headline) loads, and pressing
 *      again reuses it. Spends one `b_gen_fill` (about 50 transformations), no generation.
 *
 * The runner logs the model Cloudinary picked and the credits it reported.
 * Everything made in Cloudinary and in Postgres is deleted at the end.
 */
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { CREATIVE_KEY, creativePrompts } from "@/lib/actions/ad-direction";
import { credentials, describe, sdk, withTimeout } from "@/lib/cloudinary/client";
import { finalizeResult, resultPublicId } from "@/lib/cloudinary/generation";
import { queueEdit, saveHeadline } from "@/lib/data/edits";
import { queueFill } from "@/lib/data/renditions";
import type { Caller } from "@/lib/data/types";
import { getChat } from "@/lib/data/chats";
import { claim, complete } from "@/lib/jobs/transitions";
import { signedRenditionUrl } from "@/lib/cloudinary/urls";
import { monthOf } from "@/lib/data/usage";
import { runJob } from "@/lib/jobs/run";
import { prisma } from "@/lib/prisma";

/** A product photo to start from: the seed's perfume placeholder (Unsplash, free licence). */
const PRODUCT_URL = "https://images.unsplash.com/photo-1458538977777-0549b2370168?w=1000&q=80";
const PROMPT = "On white silk in soft morning light, minimal and luxurious";
const TIMEOUT_MS = 30_000;
/** This script spends real generations only after asking; plan limits are `check:credits`'s job. */
const NO_LIMIT = 1_000_000;

/** The throwaway user in their Personal workspace (plan 19). */
const personal = (userId: string): Caller => ({ userId, workspaceId: userId, kind: "personal" });

let failures = 0;
function report(ok: boolean, label: string, detail: string) {
  if (!ok) failures++;
  console.log(`${ok ? "✅" : "❌"} ${label} — ${detail}`);
}

/** A user, chat, photo row, message and one queued job, the way `createChat` saves them. */
async function queueJob(userId: string, photo: { publicId: string; assetId: string; width: number; height: number; bytes: number }) {
  const month = monthOf(new Date());
  // Both cases use the same throwaway user: insert it (and its month) only once.
  await prisma.user.createMany({ data: [{ id: userId }], skipDuplicates: true });
  // Plan 19: the user's Personal workspace (its id is the user's id) owns the rows.
  await prisma.workspace.createMany({ data: [{ id: userId, kind: "personal" }], skipDuplicates: true });
  await prisma.usageMonth.createMany({ data: [{ workspaceId: userId, month }], skipDuplicates: true });
  const chat = await prisma.chat.create({ data: { workspaceId: userId, userId, title: "check:provider" } });
  const asset = await prisma.asset.create({
    data: {
      chatId: chat.id,
      workspaceId: userId,
      userId,
      kind: "upload",
      publicId: photo.publicId,
      cloudinaryAssetId: photo.assetId,
      width: photo.width,
      height: photo.height,
      bytes: photo.bytes,
      format: "jpg",
    },
  });
  const message = await prisma.message.create({
    data: { chatId: chat.id, workspaceId: userId, userId, action: "generate", text: PROMPT, photoAssetId: asset.id, idempotencyKey: randomUUID() },
  });
  return prisma.generation.create({
    data: {
      chatId: chat.id,
      workspaceId: userId,
      userId,
      messageId: message.id,
      action: "generate",
      sourceAssetId: asset.id,
      cost: 0,
      usageMonth: month,
      idempotencyKey: randomUUID(),
      // Plan 08: the runner sends only the prompt saved on the job, as the app saves it.
      direction: CREATIVE_KEY,
      prompt: creativePrompts(PROMPT, randomUUID(), 1)[0],
    },
  });
}

async function refusedStart(userId: string) {
  console.log("1 · A refused start (costs nothing)");
  const job = await queueJob(userId, {
    publicId: `checks/provider/${randomUUID()}`,
    assetId: randomBytes(16).toString("hex"), // a well-formed asset id no one has
    width: 10,
    height: 10,
    bytes: 100,
  });
  const began = Date.now();
  await runJob(userId, job.id);
  const after = await prisma.generation.findUniqueOrThrow({ where: { id: job.id } });
  report(
    after.status === "failed" && (after.error ?? "").startsWith("refused:") && after.providerTaskId === null,
    "Cloudinary refuses a photo it doesn't have, and the job fails without a task",
    `${after.status}, "${after.error}", task ${after.providerTaskId ?? "none"}, ${Date.now() - began} ms`,
  );
}

async function refusedEffects(userId: string) {
  // A finished version whose file isn't in Cloudinary: a generate job completed by hand.
  const source = await queueJob(userId, {
    publicId: `checks/provider/${randomUUID()}`,
    assetId: randomBytes(16).toString("hex"),
    width: 10,
    height: 10,
    bytes: 100,
  });
  await claim(userId, source.id);
  await complete(userId, source.id, {
    publicId: `checks/provider/${randomUUID()}`,
    cloudinaryAssetId: randomBytes(16).toString("hex"),
    format: "png",
    bytes: 100,
    width: 10,
    height: 10,
  });

  for (const [action, text] of [["background", ""], ["remove", "the shadow"]] as const) {
    const queued = await queueEdit(personal(userId), { chatId: source.chatId, adId: source.id, action, text, idempotencyKey: randomUUID(), limit: NO_LIMIT });
    if (!queued.ok) {
      report(false, `${action}: queue`, queued.reason);
      continue;
    }
    const jobId = queued.jobIds[0];
    const began = Date.now();
    await runJob(userId, jobId);
    const after = await prisma.generation.findUniqueOrThrow({ where: { id: jobId } });
    const file = await finalizeResult(resultPublicId(jobId));
    report(
      after.status === "failed" && (after.error ?? "").startsWith("refused: Resource not found") && file.state === "missing",
      `${action[0].toUpperCase()}${action.slice(1)} on a version Cloudinary doesn't have fails without a file`,
      `${after.status}, "${after.error?.slice(0, 40)}…", file ${file.state}, ${Date.now() - began} ms`,
    );
  }
}

async function ask(what = "\n2 · Spend 1 real Image Generation run?"): Promise<boolean> {
  if (process.argv.includes("--yes")) return true;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${what} Type yes to continue: `);
  rl.close();
  return answer.trim().toLowerCase() === "yes";
}

async function realGeneration(userId: string, cleanup: string[]) {
  console.log("\n2 · One real generation");
  const photoId = `checks/provider/${randomUUID()}`;
  const uploaded = (await withTimeout(
    sdk().uploader.upload(PRODUCT_URL, { public_id: photoId, type: "authenticated", overwrite: false, resource_type: "image" }),
    TIMEOUT_MS,
    "upload check photo",
  )) as unknown as { asset_id: string; width: number; height: number; bytes: number };
  cleanup.push(photoId);
  report(true, "Uploaded a private product photo", `${photoId} (${uploaded.width}×${uploaded.height})`);

  const job = await queueJob(userId, {
    publicId: photoId,
    assetId: uploaded.asset_id,
    width: uploaded.width,
    height: uploaded.height,
    bytes: uploaded.bytes,
  });
  const publicId = resultPublicId(job.id);
  cleanup.push(publicId);

  const began = Date.now();
  await runJob(userId, job.id);
  const after = await prisma.generation.findUniqueOrThrow({ where: { id: job.id }, include: { result: true } });
  report(
    after.status === "succeeded" && after.result !== null && after.providerTaskId !== null,
    "The job ran start → check → rename → complete",
    `${after.status} in ${Math.round((Date.now() - began) / 1000)} s${after.error ? `, "${after.error}"` : ""}`,
  );
  if (!after.result) return;
  const result = after.result;
  report(
    result.kind === "result" && result.parentId === job.sourceAssetId && result.publicId === publicId,
    "The result is its own Asset, child of the photo, at generations/<id>",
    `${result.width}×${result.height} ${result.format}, ${Math.round(result.bytes / 1024)} KB`,
  );

  const stored = (await withTimeout(
    sdk().api.resource(publicId, { resource_type: "image", type: "authenticated" }),
    TIMEOUT_MS,
    "read result",
  )) as { type: string; tags?: string[] };
  report(stored.type === "authenticated", "Cloudinary holds it as a private image", `type ${stored.type}, tags ${stored.tags?.join(",") ?? "none"}`);

  const { cloudName } = credentials();
  const unsigned = await fetch(`https://res.cloudinary.com/${cloudName}/image/authenticated/${publicId}.${result.format}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  report(unsigned.status === 401, "An unsigned URL is refused", `HTTP ${unsigned.status}`);
  const signed = await fetch(signedRenditionUrl(publicId, { width: 1080, height: 1350, headline: null }), { signal: AbortSignal.timeout(TIMEOUT_MS) });
  report(signed.status === 200, "The signed 4:5 rendition loads", `HTTP ${signed.status}, ${signed.headers.get("content-type")}`);
}

/** Plan 09: one real Edit of a finished ad, through the app's own queue and runner. */
async function realEdit(userId: string, cleanup: string[]) {
  console.log("\n2 · One real Edit");
  const adId = `checks/provider/${randomUUID()}`;
  const uploaded = (await withTimeout(
    sdk().uploader.upload(PRODUCT_URL, { public_id: adId, type: "authenticated", overwrite: false, resource_type: "image" }),
    TIMEOUT_MS,
    "upload check ad",
  )) as unknown as { asset_id: string; width: number; height: number; bytes: number };
  cleanup.push(adId);

  // Record the uploaded photo as a finished ad: a generate job completed with that file.
  const source = await queueJob(userId, { publicId: `checks/provider/${randomUUID()}`, assetId: randomBytes(16).toString("hex"), width: 10, height: 10, bytes: 100 });
  await claim(userId, source.id);
  await complete(userId, source.id, {
    publicId: adId,
    cloudinaryAssetId: uploaded.asset_id,
    format: "jpg",
    bytes: uploaded.bytes,
    width: uploaded.width,
    height: uploaded.height,
  });
  const sourceAsset = await prisma.asset.findUniqueOrThrow({ where: { generationId: source.id } });

  const queued = await queueEdit(personal(userId), {
    chatId: source.chatId,
    adId: source.id,
    action: "edit",
    text: "make the bottle frosted matte glass",
    idempotencyKey: randomUUID(),
    limit: NO_LIMIT,
  });
  if (!queued.ok) return report(false, "Queue the edit", queued.reason);
  const jobId = queued.jobIds[0];
  cleanup.push(resultPublicId(jobId));

  const began = Date.now();
  await runJob(userId, jobId);
  const after = await prisma.generation.findUniqueOrThrow({ where: { id: jobId }, include: { result: true } });
  report(
    after.status === "succeeded" && after.providerTaskId !== null && after.result !== null,
    "The edit ran start → check → rename → complete",
    `${after.status} in ${Math.round((Date.now() - began) / 1000)} s${after.error ? `, "${after.error}"` : ""}`,
  );
  if (!after.result) return;
  report(
    after.result.parentId === sourceAsset.id && after.result.publicId === resultPublicId(jobId),
    "The edit is a new Asset, child of the ad it edited, at generations/<id>",
    `${after.result.width}×${after.result.height} ${after.result.format}`,
  );
  const signed = await fetch(signedRenditionUrl(after.result.publicId, { width: 1080, height: 1350, headline: null }), { signal: AbortSignal.timeout(TIMEOUT_MS) });
  report(signed.status === 200, "The signed 4:5 rendition of the edit loads", `HTTP ${signed.status}`);
}

/** Plan 10: one real 16:9 fill of a finished ad, through the app's own queue and runner. */
async function realFill(userId: string, cleanup: string[]) {
  console.log("\n2 · One real 16:9 fill");
  const adId = `checks/provider/${randomUUID()}`;
  const uploaded = (await withTimeout(
    sdk().uploader.upload(PRODUCT_URL, { public_id: adId, type: "authenticated", overwrite: false, resource_type: "image" }),
    TIMEOUT_MS,
    "upload check ad",
  )) as unknown as { asset_id: string; width: number; height: number; bytes: number };
  cleanup.push(adId);

  const source = await queueJob(userId, { publicId: `checks/provider/${randomUUID()}`, assetId: randomBytes(16).toString("hex"), width: 10, height: 10, bytes: 100 });
  await claim(userId, source.id);
  await complete(userId, source.id, {
    publicId: adId,
    cloudinaryAssetId: uploaded.asset_id,
    format: "jpg",
    bytes: uploaded.bytes,
    width: uploaded.width,
    height: uploaded.height,
  });
  const sourceAsset = await prisma.asset.findUniqueOrThrow({ where: { generationId: source.id } });
  await saveHeadline(userId, source.chatId, source.id, "Cold brew, reimagined");

  const queued = await queueFill(personal(userId), { chatId: source.chatId, adId: source.id, idempotencyKey: randomUUID(), limit: NO_LIMIT });
  if (!queued.ok) return report(false, "Queue the fill", queued.reason);
  cleanup.push(resultPublicId(queued.jobId));

  const began = Date.now();
  await runJob(userId, queued.jobId);
  const after = await prisma.generation.findUniqueOrThrow({ where: { id: queued.jobId }, include: { result: true } });
  report(
    after.status === "succeeded" && after.result !== null,
    "The fill ran check (423 → 200) → store → complete",
    `${after.status} in ${Math.round((Date.now() - began) / 1000)} s${after.error ? `, "${after.error}"` : ""}`,
  );
  if (!after.result) return;
  report(
    after.result.parentId === sourceAsset.id && after.result.publicId === resultPublicId(queued.jobId) && after.result.width === 1920 && after.result.height === 1080,
    "The fill is a 1920×1080 child Asset of the ad, at generations/<id>",
    `${after.result.width}×${after.result.height} ${after.result.format}`,
  );
  const stored = (await withTimeout(
    sdk().api.resource(after.result.publicId, { type: "authenticated" }),
    TIMEOUT_MS,
    "read fill",
  )) as { type: string };
  report(stored.type === "authenticated", "Cloudinary holds the fill as a private image", `type ${stored.type}`);

  const chat = await getChat(userId, source.chatId);
  const ad = chat?.messages.flatMap((m) => (m.role === "assistant" ? m.ads : [])).find((a) => a.id === source.id);
  const wide = ad?.formats?.["16:9"];
  const view = wide ? await fetch(wide.url, { signal: AbortSignal.timeout(60_000) }) : null;
  report(
    view?.status === 200 && (wide?.url.includes(`/generations/${queued.jobId}`) ?? false) && !(wide?.url.includes("gen_fill") ?? true),
    "The ad's 16:9 is a signed crop of the stored fill, with its headline",
    `HTTP ${view?.status}, ${view?.headers.get("content-type")}`,
  );
  if (view?.ok && process.argv.includes("--save")) {
    const { writeFile } = await import("node:fs/promises");
    const file = process.argv[process.argv.indexOf("--save") + 1];
    await writeFile(file, Buffer.from(await view.arrayBuffer()));
    console.log(`  saved ${file}`);
  }

  const again = await queueFill(personal(userId), { chatId: source.chatId, adId: source.id, idempotencyKey: randomUUID(), limit: NO_LIMIT });
  const count = await prisma.generation.count({ where: { userId, action: "fill" } });
  report(again.ok && again.repeat && again.jobId === queued.jobId && count === 1, "Extending again reuses it: one fill, nothing re-run", `${count} fill job(s)`);
}

async function main() {
  const userId = `user_check_provider_${randomUUID().slice(0, 8)}`;
  const cleanup: string[] = [];
  try {
    await refusedStart(userId);
    await refusedEffects(userId);
    if (process.argv.includes("--fill")) {
      if (await ask("\n2 · Spend one real 16:9 generative fill (about 50 transformations)?")) await realFill(userId, cleanup);
      else console.log("Skipped the real fill.");
    } else if (process.argv.includes("--edit")) {
      if (await ask("\n2 · Spend 1 real Image Generation run on an Edit?")) await realEdit(userId, cleanup);
      else console.log("Skipped the real edit.");
    } else if (await ask()) {
      await realGeneration(userId, cleanup);
    } else {
      console.log("Skipped the real generation.");
    }
  } finally {
    for (const publicId of cleanup) {
      for (const type of ["authenticated", "upload"] as const) {
        await withTimeout(sdk().uploader.destroy(publicId, { type, invalidate: true }), TIMEOUT_MS, "destroy").catch(
          (error) => console.error(`cleanup ${publicId} (${type}): ${describe(error)}`),
        );
      }
    }
    // Workspace first (its rows cascade), then the person (RESTRICT while they authored rows).
    await prisma.workspace.deleteMany({ where: { id: userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    console.log(`\nCleaned up ${cleanup.length} Cloudinary image(s) and the throwaway user.`);
    await prisma.$disconnect();
  }
  console.log(failures === 0 ? "All checks passed." : `${failures} check(s) failed.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
