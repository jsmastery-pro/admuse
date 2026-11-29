/**
 * Run AI jobs (plan 07). `createChat` calls `runJobs` in `after()`, once the transaction
 * that queued them has committed, so the browser already has its answer.
 *
 * One job, step by step (transaction → network call → transaction, invariant 5):
 *   1. claim         queued → running (0 rows: someone else has it; stop)
 *                    then read the prompt saved with the job (plan 08); none → fail
 *   2. start         [network] one Cloudinary request, never repeated (a repeat bills again)
 *   3. saveTask      remember the task id
 *   4. check         [network] every 2 s until 90 s after the claim
 *   5. finalize      [network] make the image private and read its real size
 *   6. complete      running → succeeded + the result Asset, or fail (with refund)
 *
 * If we don't know whether the start reached Cloudinary (timeout, 5xx), we never send it
 * again: we look for `generations/<id>` instead (invariant 10), then complete or fail.
 * If this process dies mid-job, the row stays `running` for the sweeper (lesson 12).
 */
import { prisma } from "@/lib/prisma";
import { checkTask, finalizeResult, resultPublicId, startGeneration } from "@/lib/cloudinary/generation";
import { claim, complete, fail, saveTask } from "./transitions";

const TICK_MS = 2_000;
/** Looking for a file by public id uses the rate-limited Admin API, so less often. */
const FIND_EVERY_MS = 10_000;
const DEADLINE_MS = 90_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Run these jobs side by side. Never throws: each job ends succeeded, failed, or for the sweeper. */
export async function runJobs(userId: string, jobIds: string[]): Promise<void> {
  await Promise.allSettled(jobIds.map((id) => runJob(userId, id)));
}

export async function runJob(userId: string, jobId: string): Promise<void> {
  const tag = `[job ${jobId.slice(0, 8)}]`;
  try {
    await run(userId, jobId, tag);
  } catch (error) {
    // A bug or a database outage. Fail it (refunds once); if even that fails, the sweeper will.
    console.error(tag, error);
    await fail(userId, jobId, "internal error").catch((failError) => console.error(tag, "fail:", failError));
  }
}

async function run(userId: string, jobId: string, tag: string): Promise<void> {
  if (!(await claim(userId, jobId))) return;

  const job = await prisma.generation.findFirstOrThrow({
    where: { id: jobId, userId },
    select: {
      startedAt: true,
      prompt: true,
      sourceAsset: { select: { cloudinaryAssetId: true } },
    },
  });
  // Plan 08: send only what was saved when the job was queued. A job queued before the
  // prompt column existed has nothing recorded, so it fails (nothing billed) rather than
  // sending text nobody saved.
  if (!job.prompt) {
    console.warn(tag, "no saved prompt");
    await fail(userId, jobId, "no saved prompt");
    return;
  }
  const publicId = resultPublicId(jobId);
  const deadline = (job.startedAt ?? new Date()).getTime() + DEADLINE_MS;
  const began = Date.now();

  const start = await startGeneration({
    publicId,
    referenceAssetId: job.sourceAsset.cloudinaryAssetId,
    prompt: job.prompt,
  });
  if (start.kind === "refused") {
    console.warn(tag, start.reason);
    await fail(userId, jobId, start.reason);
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
    await saveTask(userId, jobId, taskId);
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
        await fail(userId, jobId, task.reason);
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
      if (await complete(userId, jobId, found.result)) console.info(tag, "succeeded");
      return;
    }
    lastProblem = found.state === "missing" ? "no result yet" : found.reason;
  }

  // Deadline: one last look, so a result that arrived just now still counts.
  const last = await finalizeResult(publicId);
  if (last.state === "ready") {
    if (await complete(userId, jobId, last.result)) console.info(tag, "succeeded at the deadline");
    return;
  }
  const reason = `timed out after ${DEADLINE_MS / 1000} s${lastProblem ? ` (${lastProblem})` : ""}`;
  console.warn(tag, reason);
  await fail(userId, jobId, reason);
}
