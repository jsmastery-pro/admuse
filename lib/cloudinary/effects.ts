/**
 * Cloudinary's generative effects as jobs (plan 09): Background (`e_gen_background_replace`)
 * and Remove (`e_gen_remove`), and the 16:9 fill (`b_gen_fill`, plan 10). Jobs
 * (`lib/jobs/run.ts`) call only these functions.
 *
 * These effects have no task API: an effect is made the first time its URL is requested,
 * and Cloudinary answers 423 until it is ready. So a job:
 *   1. builds the signed URL for its saved effect on the source image (`effectUrl`);
 *   2. asks for it every 2 s (`checkEffect`): 423 waits, 200 is ready, a 4xx is a refusal;
 *   3. uploads that URL to `generations/<generationId>` (`storeEffect`), a private asset of its own;
 *   4. reads it back with `finalizeResult` (generation.ts), like any other result.
 *
 * Why this is safe to repeat (invariant 10): Cloudinary identifies a derived image by its
 * URL, so asking for the same URL again never makes or bills it twice; and the upload goes
 * to a fixed public id with `overwrite: false`. The URL names `.png` and never `f_auto`:
 * `f_auto` would make one AI derivation per browser format, each billed (AGENTS.md).
 */
import { z } from "zod";
import { isFillRequest } from "@/lib/actions/ad-direction";
import { describe, sdk, withTimeout } from "./client";
import { RESULTS_PRESET } from "./generation";

const CHECK_TIMEOUT_MS = 10_000;
const STORE_TIMEOUT_MS = 30_000;

/**
 * Effect strings come only from `lib/actions/ad-direction.ts`, in plain words
 * (`gen_remove:prompt_the coffee cup;remove-shadow_true`). Nothing else gets in.
 */
const Effect = z
  .string()
  .max(1000)
  .regex(/^gen_(background_replace|remove)(:[\p{L}\p{N} '.\-_;:]+)?$/u);

/**
 * The signed URL of one saved request on one stored image: an effect (`gen_remove:…`,
 * sent as `e_gen_remove:…`) or a fill (`b_gen_fill,c_pad,…`, sent as it is; only the
 * exact strings in `FILLS`). A local hash, no network call.
 * Strict transformations serve it only because it is signed.
 *
 * `raw_transformation`, not `transformation: [{ effect }]`: Cloudinary checks the
 * signature against the *decoded* transformation. Given plain words, the SDK signs them
 * as they are and writes spaces as `%20` in the URL. Given `{ effect }`, it turns spaces
 * into `_`, and with a pre-encoded `%20` next to a `;` its signature is refused (401).
 * Proven by `npm run probe:effects`, case 1.
 */
export function effectUrl(sourcePublicId: string, effect: string): string {
  return sdk().url(sourcePublicId, {
    type: "authenticated",
    sign_url: true,
    secure: true,
    raw_transformation: isFillRequest(effect) ? effect : `e_${Effect.parse(effect)}`,
    format: "png",
  });
}

export type EffectState =
  | { state: "ready" }
  /** Cloudinary is still making it (423). */
  | { state: "waiting" }
  /** Cloudinary said no (4xx). Nothing was made, so nothing was billed. */
  | { state: "refused"; reason: string }
  /** We couldn't tell this time (timeout, network, 5xx, rate limit). Ask again. */
  | { state: "unreachable"; reason: string };

/** `X-Cld-Error` is free text from Cloudinary: keep it short and on one line. */
const CldError = z.string().trim().min(1).max(2000).transform((text) => text.replace(/\s+/g, " ").slice(0, 200));

/** Ask whether the effect is ready. A HEAD request: it starts the effect if needed, and downloads nothing. */
export async function checkEffect(url: string): Promise<EffectState> {
  let response: Response;
  try {
    response = await fetch(url, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
  } catch (error) {
    return { state: "unreachable", reason: error instanceof Error ? error.name : "network error" };
  }
  const error = CldError.safeParse(response.headers.get("x-cld-error"));
  const detail = error.success ? error.data : `HTTP ${response.status}`;

  if (response.status === 200) {
    // A 200 can still carry an error header (AGENTS.md: silent failures). Then it isn't ours.
    if (error.success) return { state: "refused", reason: `refused: ${detail}` };
    if (!(response.headers.get("content-type") ?? "").startsWith("image/")) return { state: "unreachable", reason: "not an image" };
    return { state: "ready" };
  }
  if (response.status === 423) return { state: "waiting" };
  // 420 and 429 are rate limits: wait and ask again.
  if (response.status === 420 || response.status === 429) return { state: "unreachable", reason: detail };
  if (response.status >= 400 && response.status < 500) return { state: "refused", reason: `refused: ${detail}` };
  return { state: "unreachable", reason: detail };
}

/** The upload's answer, checked at the boundary. `finalizeResult` reads the rest. */
const Uploaded = z.object({ public_id: z.string(), type: z.string() });

export type StoreResult = { ok: true } | { ok: false; reason: string };

/**
 * Copy the finished effect into its own private asset at `publicId`. Safe to repeat:
 * `overwrite: false` returns the existing asset instead of replacing its pixels
 * (invariant 6), and the effect URL is already made, so nothing is billed again.
 * A failure here is never final: the runner looks for the file with `finalizeResult`.
 */
export async function storeEffect(url: string, publicId: string): Promise<StoreResult> {
  try {
    const answer = await withTimeout(
      sdk().uploader.upload(url, {
        public_id: publicId,
        type: "authenticated",
        overwrite: false,
        resource_type: "image",
        upload_preset: RESULTS_PRESET,
      }),
      STORE_TIMEOUT_MS,
      "store effect",
    );
    const uploaded = Uploaded.safeParse(answer);
    if (!uploaded.success || uploaded.data.public_id !== publicId) return { ok: false, reason: "store: unexpected answer" };
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: `store: ${describe(error)}` };
  }
}
