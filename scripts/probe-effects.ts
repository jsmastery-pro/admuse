/**
 * npm run probe:effects (plan 09, step 1): how Cloudinary's generative effects behave on
 * this account, before the job runner relies on them.
 *
 * Free:
 *   1. Signatures of effect URLs with spaces, `'`, `é` and `;` are accepted. Asked of a public id
 *      that doesn't exist, so nothing is made: "Resource not found" means the signature passed;
 *      a bad signature gets 401 or a 404 with no `X-Cld-Error`.
 *   2. An effect on a public id that doesn't exist: status and `X-Cld-Error`.
 * Paid (asks first; `--yes` skips the question):
 *   3. Background with no prompt and only a seed: HEAD statuses until 200, then stored.
 *   4. Remove of an object the photo doesn't have: what comes back.
 *
 * `--remove-only` runs only case 4. Everything it uploads is deleted at the end.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { describe, sdk, withTimeout } from "@/lib/cloudinary/client";
import { checkEffect, effectUrl, storeEffect } from "@/lib/cloudinary/effects";
import { finalizeResult } from "@/lib/cloudinary/generation";

const PRODUCT_URL = "https://images.unsplash.com/photo-1458538977777-0549b2370168?w=1000&q=80";
const DEADLINE_MS = 90_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function ask(question: string): Promise<boolean> {
  if (process.argv.includes("--yes")) return true;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} Type yes to continue: `);
  rl.close();
  return answer.trim().toLowerCase() === "yes";
}

/** Ask for one effect every 2 s; print each status; return when it ends. */
async function follow(label: string, url: string) {
  console.log(`\n${label}\n  ${url.replace(/s--[^/]+--/, "s--…--")}`);
  const began = Date.now();
  const seen: string[] = [];
  while (Date.now() - began < DEADLINE_MS) {
    const state = await checkEffect(url);
    const t = ((Date.now() - began) / 1000).toFixed(1);
    seen.push(`${t}s ${state.state}${"reason" in state ? ` (${state.reason})` : ""}`);
    if (state.state === "ready" || state.state === "refused") break;
    await sleep(2_000);
  }
  console.log(`  ${seen.join("\n  ")}`);
  return seen.at(-1) ?? "";
}

async function main() {
  const cleanup: string[] = [];
  const photoId = `checks/effects/${randomUUID()}`;
  try {
    const uploaded = (await withTimeout(
      sdk().uploader.upload(PRODUCT_URL, { public_id: photoId, type: "authenticated", overwrite: false, resource_type: "image" }),
      30_000,
      "upload check photo",
    )) as unknown as { width: number; height: number };
    cleanup.push(photoId);
    console.log(`Uploaded ${photoId} (${uploaded.width}×${uploaded.height})`);

    // 1. Free: signatures of effects with spaces, punctuation and accents, on a missing image.
    const nowhere = `checks/effects/${randomUUID()}`;
    for (const effect of [
      "gen_remove:prompt_the cup's café sign;remove-shadow_true",
      "gen_background_replace:prompt_a marble kitchen counter;seed_1",
    ]) {
      const answer = await fetch(effectUrl(nowhere, effect), { method: "HEAD", signal: AbortSignal.timeout(10_000) });
      const accepted = answer.status === 404 && (answer.headers.get("x-cld-error") ?? "").startsWith("Resource not found");
      console.log(`1 · ${accepted ? "✅ signature accepted" : `❌ HTTP ${answer.status}`}: ${effect}`);
    }

    // 2. Free: an effect on a missing image.
    const missing = effectUrl(`checks/effects/${randomUUID()}`, "gen_background_replace:seed_1");
    const missingAnswer = await fetch(missing, { method: "HEAD", signal: AbortSignal.timeout(10_000) });
    console.log(`2 · Effect on a missing image: HTTP ${missingAnswer.status} "${missingAnswer.headers.get("x-cld-error") ?? ""}"`);
    console.log(`  checkEffect → ${JSON.stringify(await checkEffect(missing))}`);

    const removeOnly = process.argv.includes("--remove-only");
    const spend = removeOnly ? "1 Remove (~50 transformations)" : "1 Background (~230 transformations) and 1 Remove (~50)";
    if (!(await ask(`\nSpend ${spend}?`))) return;

    // 3. Background, seed only, then stored as its own private asset.
    const bg = effectUrl(photoId, "gen_background_replace:seed_4821");
    const end = removeOnly ? "skipped" : await follow("3 · Background, no prompt, seed 4821", bg);
    if (end.includes("ready")) {
      const storeId = `checks/effects/${randomUUID()}`;
      const stored = await storeEffect(bg, storeId);
      cleanup.push(storeId);
      const again = await storeEffect(bg, storeId); // a repeat must be harmless
      const found = await finalizeResult(storeId);
      console.log(`  store: ${JSON.stringify(stored)}, repeat: ${JSON.stringify(again)}, read back: ${JSON.stringify(found)}`);
    }

    // 4. Remove something the photo doesn't have.
    await follow("4 · Remove an object that isn't there", effectUrl(photoId, "gen_remove:prompt_a red bicycle;remove-shadow_true"));
  } finally {
    for (const id of cleanup) {
      await withTimeout(sdk().uploader.destroy(id, { type: "authenticated", invalidate: true }), 20_000, "destroy")
        .then(() => console.log(`deleted ${id}`))
        .catch((error) => console.error(`could not delete ${id}: ${describe(error)}`));
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
