/**
 * Run AI jobs (plan 07). `createChat` and `editAd` call `runJobs` in `after()`, once the
 * transaction that queued them has committed, so the browser already has its answer.
 *
 * Two engines (plan 09): Generate and Edit go through the Image Generation API (below);
 * Background, Remove and the 16:9 fill (plan 10) are Cloudinary effects (`runEffect`, further down).
 *
 * One job, step by step (transaction → network call → transaction, invariant 5):
 *   1. claim         queued → running (0 rows: someone else has it; stop)
 *                    then read the prompt saved with the job (plan 08); none → fail
 *   2. start         [network] one Cloudinary request, never repeated (a repeat bills again)
 *   3. saveTask      remember the task id
 *   4. check         [network] every 2 s until 150 s after the claim
 *   5. finalize      [network] make the image private and read its real size
 *   6. complete      running → succeeded + the result Asset, or fail (with refund)
 *
 * If we don't know whether the start reached Cloudinary (timeout, 5xx), we never send it
 * again: we look for `generations/<id>` instead (invariant 10), then complete or fail.
 * If this process dies mid-job, the row stays `running` for the sweeper (lesson 12).
 */
import { prisma } from "@/lib/prisma";
import { EDITS } from "@/lib/actions/edit";
import { FILL_ENGINE } from "@/lib/actions/fill";
import { checkEffect, effectUrl, storeEffect } from "@/lib/cloudinary/effects";
import { checkTask, finalizeResult, resultPublicId, startGeneration } from "@/lib/cloudinary/generation";
import { editUsesOriginal } from "@/lib/actions/ad-direction";
import type { GenerationAction } from "@/lib/generated/prisma/client";
import { claim, complete, fail, saveTask } from "./transitions";

const TICK_MS = 2_000;
/** Looking for a file by public id uses the rate-limited Admin API, so less often. */
const FIND_EVERY_MS = 10_000;
/**
 * Plan 16: 150 s (was 90). GPT Image 2.5 at 2K, with up to two reference images, is slower
 * than plan 07's economy model, and a result that lands after the deadline is still billed
 * by Cloudinary while the job is refunded and the image lost. Vercel's function limit (300 s)
 * leaves room for the finalize step.
 */
const DEADLINE_MS = 150_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Run these jobs side by side. Never throws: each job ends succeeded, failed, or for the sweeper. */
export async function runJobs(workspaceId: string, jobIds: string[]): Promise<void> {
  await Promise.allSettled(jobIds.map((id) => runJob(workspaceId, id)));
}

export async function runJob(workspaceId: string, jobId: string): Promise<void> {
  const tag = `[job ${jobId.slice(0, 8)}]`;
  try {
    await run(workspaceId, jobId, tag);
  } catch (error) {
    // A bug or a database outage. Fail it (refunds once); if even that fails, the sweeper will.
    console.error(tag, error);
    await fail(workspaceId, jobId, "internal error").catch((failError) => console.error(tag, "fail:", failError));
  }
}

async function run(workspaceId: string, jobId: string, tag: string): Promise<void> {
  if (!(await claim(workspaceId, jobId))) return;

  const job = await prisma.generation.findFirstOrThrow({
    where: { id: jobId, workspaceId },
    select: {
      startedAt: true,
      action: true,
      prompt: true,
      sourceAsset: { select: { cloudinaryAssetId: true, publicId: true } },
      // The chat's product photo: an Edit sends it as [2] so the product stays the real one (plan 16).
      chat: {
        select: {
          assets: { where: { kind: "upload" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 1, select: { cloudinaryAssetId: true } },
        },
      },
    },
  });
  // Plan 08: send only what was saved when the job was queued. A job queued before the
  // prompt column existed has nothing recorded, so it fails (nothing billed) rather than
  // sending text nobody saved.
  if (!job.prompt) {
    console.warn(tag, "no saved prompt");
    await fail(workspaceId, jobId, "no saved prompt");
    return;
  }
  const publicId = resultPublicId(jobId);
  const deadline = (job.startedAt ?? new Date()).getTime() + DEADLINE_MS;
  const began = Date.now();

  if (engineFor(job.action) === "effect") {
    await runEffect({ workspaceId, jobId, tag, sourcePublicId: job.sourceAsset.publicId, effect: job.prompt, publicId, deadline });
    return;
  }

  // [1] is always the source. An Edit whose saved prompt names [2] also gets the original
  // product photo (or, if a chat somehow has none, its source again, so [2] still exists).
  const source = job.sourceAsset.cloudinaryAssetId;
  const original = job.chat.assets[0]?.cloudinaryAssetId ?? source;
  const references = job.action === "edit" && editUsesOriginal(job.prompt) ? [source, original] : [source];
  const start = await startGeneration({ publicId, referenceAssetIds: references, prompt: job.prompt });
  if (start.kind === "refused") {
    console.warn(tag, start.reason);
    await fail(workspaceId, jobId, start.reason);
    return;
  }

  // "task": ask Cloudinary about the task. "find": look for the file itself (unknown start,
  // or a completed task whose file isn't private and readable yet).
  let mode: "task" | "find" = "find";
  let taskId: string | null = null;
  let lastProblem = start.kind === "unknown" ? start.reason : "";
  let lastFind = 0;
  if (start.kind === "started") {
    taskId = start.taskId;
    mode = "task";
    await saveTask(workspaceId, jobId, taskId);
    console.info(tag, `started, ${start.credits ?? "?"} credit(s) reported`);
  } else {
    console.warn(tag, `${start.reason}; looking for ${publicId} instead of re-sending`);
  }

  while (Date.now() < deadline) {
    await sleep(TICK_MS);

    if (mode === "task" && taskId) {
      const task = await checkTask(taskId, publicId);
      if (task.state === "waiting") continue;
      if (task.state === "unreachable") {
        lastProblem = task.reason;
        continue;
      }
      if (task.state === "failed") {
        console.warn(tag, task.reason);
        await fail(workspaceId, jobId, task.reason);
        return;
      }
      const seconds = Math.round((Date.now() - began) / 1000);
      console.info(tag, `generated in ${seconds} s by ${task.modelId ?? "?"}, ${task.credits ?? "?"} credit(s) reported`);
      mode = "find";
      lastFind = 0; // finalize on this same tick
    }

    // Right after a completed task: every tick. After an unknown start: every 10 s.
    if (taskId === null && Date.now() - lastFind < FIND_EVERY_MS) continue;
    lastFind = Date.now();
    const found = await finalizeResult(publicId);
    if (found.state === "ready") {
      if (await complete(workspaceId, jobId, found.result)) console.info(tag, "succeeded");
      return;
    }
    lastProblem = found.state === "missing" ? "no result yet" : found.reason;
  }

  // Deadline: one last look, so a result that arrived just now still counts.
  const last = await finalizeResult(publicId);
  if (last.state === "ready") {
    if (await complete(workspaceId, jobId, last.result)) console.info(tag, "succeeded at the deadline");
    return;
  }
  const reason = `timed out after ${DEADLINE_MS / 1000} s${lastProblem ? ` (${lastProblem})` : ""}`;
  console.warn(tag, reason);
  await fail(workspaceId, jobId, reason);
}

/**
 * Which engine runs a job: the pill table in `lib/actions/edit.ts`, the 16:9 fill
 * (`lib/actions/fill.ts`, plan 10); Generate is Image Generation.
 */
function engineFor(action: GenerationAction) {
  if (action === "fill") return FILL_ENGINE;
  return action in EDITS ? EDITS[action as keyof typeof EDITS].engine : "image_to_image";
}

type EffectJob = {
  workspaceId: string;
  jobId: string;
  tag: string;
  sourcePublicId: string;
  /** The effect string saved on the job (`Generation.prompt`), sent unchanged. */
  effect: string;
  publicId: string;
  deadline: number;
};

/**
 * Background and Remove (plan 09). No task id here: the effect is named by its signed URL,
 * so every step can repeat without billing again (invariant 10).
 *   1. check   [network] HEAD the effect URL every 2 s: 423 waits, 200 is ready, 4xx fails
 *   2. store   [network] upload that URL to generations/<id> (overwrite: false, safe to repeat)
 *   3. find    [network] finalizeResult: private, read back, validated
 *   4. complete or fail [transaction]
 */
async function runEffect({ workspaceId, jobId, tag, sourcePublicId, effect, publicId, deadline }: EffectJob): Promise<void> {
  let url: string;
  try {
    url = effectUrl(sourcePublicId, effect);
  } catch {
    // The saved effect isn't one ad-direction.ts writes. Send nothing.
    await fail(workspaceId, jobId, "invalid saved effect");
    return;
  }

  const began = Date.now();
  let ready = false;
  let lastProblem = "";
  while (Date.now() < deadline) {
    if (!ready) {
      const state = await checkEffect(url);
      if (state.state === "refused") {
        console.warn(tag, state.reason);
        await fail(workspaceId, jobId, state.reason);
        return;
      }
      if (state.state === "unreachable") lastProblem = state.reason;
      if (state.state === "ready") {
        ready = true;
        console.info(tag, `effect ready in ${Math.round((Date.now() - began) / 1000)} s`);
      }
    }

    if (ready) {
      const stored = await storeEffect(url, publicId);
      if (!stored.ok) lastProblem = stored.reason; // maybe stored anyway: look for it
      const found = await finalizeResult(publicId);
      if (found.state === "ready") {
        if (await complete(workspaceId, jobId, found.result)) console.info(tag, "succeeded");
        return;
      }
      if (found.state === "retry") lastProblem = found.reason;
    }
    await sleep(TICK_MS);
  }

  // Deadline: one last look, so a copy that landed just now still counts.
  const last = await finalizeResult(publicId);
  if (last.state === "ready") {
    if (await complete(workspaceId, jobId, last.result)) console.info(tag, "succeeded at the deadline");
    return;
  }
  const reason = `timed out after ${DEADLINE_MS / 1000} s${lastProblem ? ` (${lastProblem})` : ready ? "" : " (effect not ready)"}`;
  console.warn(tag, reason);
  await fail(workspaceId, jobId, reason);
}
