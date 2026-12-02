/**
 * Cloudinary Image Generation (plan 07): start one AI image, check on it, and turn
 * the result into a private asset. Jobs (`lib/jobs/`) call only these functions.
 *
 * API: https://cloudinary.com/documentation/image_generation_api_reference (v1.5.0).
 * The Node SDK 2.11.0 has no methods for it, so start and check are plain `fetch`
 * calls with Basic auth; the rename and the Admin API read use the SDK.
 *
 * Rules this module keeps:
 *  - Every call has a timeout (invariant 10). Checks, finds and renames are safe to
 *    repeat. `startGeneration` is NEVER repeated by anyone: a second start bills again.
 *  - Every answer is validated with zod before anything reads it (invariant 9).
 *  - The result's public id is chosen by us, `generations/<generationId>` (invariant 8),
 *    so a start whose answer we never saw can still be found.
 */
import { z } from "zod";
import { credentials, describe, httpCode, sdk, withTimeout } from "./client";

/** The signed preset every result is stored with. `npm run setup:cloudinary` creates or fixes it. */
export const RESULTS_PRESET = "admuse_results";
export const RESULT_TAG = "admuse-result";

/**
 * What the preset must say. The API ignores `type` (AGENTS.md gotcha), so results still
 * land as public `upload` and `finalizeResult` renames them; `type` is set anyway so the
 * preset says what we mean. Without our own preset, the account's default would apply.
 */
export const RESULTS_PRESET_SETTINGS = {
  unsigned: false,
  type: "authenticated",
  overwrite: false,
  unique_filename: false,
  use_filename: false,
  tags: RESULT_TAG,
} as const;

/** Where a job's image lives. Deterministic, so a retry or the sweeper finds it. */
export function resultPublicId(generationId: string): string {
  return `generations/${z.uuid().parse(generationId)}`;
}

const START_TIMEOUT_MS = 15_000;
const CHECK_TIMEOUT_MS = 10_000;
const ADMIN_TIMEOUT_MS = 10_000;

/* Responses, checked at the boundary */

const TaskId = z.string().regex(/^[a-f0-9]{1,256}$/);

const Storage = z.discriminatedUnion("storage_type", [
  z.object({
    storage_type: z.literal("managed_asset"),
    public_id: z.string(),
    resource_type: z.string(),
    type: z.string(),
  }),
  z.object({ storage_type: z.literal("temporary") }),
]);

const GeneratedAsset = z.object({
  storage: Storage,
  model: z.object({ id: z.string() }).optional(),
});

const Limits = z
  .object({
    addons_quota: z
      .array(z.object({ type: z.string(), used_by_request: z.number().nullable().optional() }))
      .optional(),
  })
  .optional();

const TaskEnvelope = z.object({
  data: z.object({
    task_id: TaskId,
    status: z.enum(["pending", "processing", "completed", "failed"]),
    result: z.object({ assets: z.array(GeneratedAsset).min(1) }).nullish(),
  }),
  limits: Limits,
});

const ErrorEnvelope = z.object({
  error: z.object({
    category: z.string().optional(),
    code: z.string().optional(),
    message: z.string().optional(),
  }),
});

/** The Admin API's answer for a stored result. Only these fields are kept. */
const StoredImage = z.object({
  asset_id: z.string().min(1),
  public_id: z.string(),
  resource_type: z.literal("image"),
  type: z.literal("authenticated"),
  format: z.string().min(1).max(10),
  bytes: z.number().int().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

/* Requests */

function endpoint(path: string): string {
  return `https://api.cloudinary.com/v2/generate/${credentials().cloudName}/${path}`;
}

function headers(): HeadersInit {
  const { apiKey, apiSecret } = credentials();
  return {
    Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`,
    "Content-Type": "application/json",
  };
}

/** Image Generation credits this answer reports, when it reports them. */
function creditsUsed(limits: z.infer<typeof Limits>): number | null {
  return limits?.addons_quota?.find((q) => q.type === "image_generation")?.used_by_request ?? null;
}

/** "user_error MG_00001 (HTTP 400)": short enough for `Generation.error`, with no secrets. */
function refusal(status: number, body: unknown): string {
  const parsed = ErrorEnvelope.safeParse(body);
  const { category, code } = parsed.success ? parsed.data.error : {};
  return [category, code, `(HTTP ${status})`].filter(Boolean).join(" ");
}

/**
 * The image model, pinned (plan 16, the user's choice): GPT Image 2.5 Flare, the edit
 * version the `image_to_image` endpoint takes. Cloudinary describes it as "fast,
 * high-quality general-purpose generation, with natural lighting, rich textures, complex
 * layouts". It costs about 8 Image Generation credits an image (plan 07's measurement,
 * when auto picked it), about 4x economy_fast, and ignores `seed`.
 */
export const IMAGE_MODEL = "gpt-image-2.5-flare-edit";

export type StartInput = {
  /** `resultPublicId(generationId)`. */
  publicId: string;
  /**
   * Cloudinary `asset_id`s of the reference images, in prompt order: [1] first. A Generate
   * sends the product photo; an Edit sends the version being edited, then the original
   * product photo as [2] (plan 16). At most 4 (the model's limit).
   */
  referenceAssetIds: string[];
  /** The full prompt saved on the job (`lib/actions/ad-direction.ts`), sent unchanged. */
  prompt: string;
};

export type StartResult =
  /** Accepted: check the task. */
  | { kind: "started"; taskId: string; credits: number | null }
  /** Cloudinary said no. Nothing started, nothing was billed. */
  | { kind: "refused"; reason: string }
  /** We don't know whether it started (timeout, network, 5xx). Never re-send: look for the file. */
  | { kind: "unknown"; reason: string };

/**
 * Start one image, asynchronously. Called once per job, never retried: a repeat
 * start to the same public id bills again (AGENTS.md gotcha).
 */
export async function startGeneration(input: StartInput): Promise<StartResult> {
  if (input.referenceAssetIds.length < 1 || input.referenceAssetIds.length > 4) {
    return { kind: "refused", reason: "refused: 1 to 4 reference images" };
  }
  const body = {
    prompt: input.prompt,
    reference_images: input.referenceAssetIds.map((assetId) => ({ source_type: "managed_asset", asset_id: assetId })),
    // Plan 16 (user's choice): pinned, instead of plan 07's auto economy_fast (flux-2-flash),
    // which drew garbled text, invented props and redrew the product.
    model: { id: IMAGE_MODEL },
    // 3:4 is the closest supported ratio to our default 4:5; 2K keeps 1080 px crops sharp.
    image_size: { aspect_ratio: "3:4", resolution: "2K" },
    format: "png",
    target: { target_type: "managed_asset", public_id: input.publicId, upload_preset: RESULTS_PRESET },
    async: true,
  };

  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(endpoint("image_to_image"), {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(START_TIMEOUT_MS),
    });
    answer = await response.json().catch(() => null);
  } catch (error) {
    return { kind: "unknown", reason: `start: ${error instanceof Error ? error.name : "network error"}` };
  }

  if (response.status === 202) {
    const task = TaskEnvelope.safeParse(answer);
    if (task.success) return { kind: "started", taskId: task.data.data.task_id, credits: creditsUsed(task.data.limits) };
    return { kind: "unknown", reason: "start: unexpected answer" };
  }
  // 4xx: invalid, unauthorized, add-on inactive (403), not found, content check (422), rate limit (429).
  // The API refused before starting anything.
  if (response.status >= 400 && response.status < 500) {
    if (response.status === 403) console.error("[generation] 403: is the Image Generation add-on active?");
    return { kind: "refused", reason: `refused: ${refusal(response.status, answer)}` };
  }
  // 200 (it finished synchronously anyway), 5xx or anything else: it may exist. Look for it.
  return { kind: "unknown", reason: `start: HTTP ${response.status}` };
}

export type TaskState =
  | { state: "waiting" }
  | { state: "completed"; modelId: string | null; credits: number | null }
  | { state: "failed"; reason: string }
  /** We couldn't tell this time (timeout, network, 5xx). Ask again on the next tick. */
  | { state: "unreachable"; reason: string };

/** Check one task. Safe to repeat. `expectedPublicId` guards against a result stored anywhere else. */
export async function checkTask(taskId: string, expectedPublicId: string): Promise<TaskState> {
  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(endpoint(`tasks/${TaskId.parse(taskId)}`), {
      headers: headers(),
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    answer = await response.json().catch(() => null);
  } catch (error) {
    return { state: "unreachable", reason: error instanceof Error ? error.name : "network error" };
  }
  if (!response.ok) return { state: "unreachable", reason: `task: ${refusal(response.status, answer)}` };

  const parsed = TaskEnvelope.safeParse(answer);
  if (!parsed.success) return { state: "unreachable", reason: "task: unexpected answer" };
  const { status, result } = parsed.data.data;

  if (status === "pending" || status === "processing") return { state: "waiting" };
  if (status === "failed") return { state: "failed", reason: "task failed" };

  const asset = result?.assets[0];
  if (!asset) return { state: "unreachable", reason: "task: completed without a result" };
  // A key without upload permission gets a short-lived link instead of a stored asset (gotcha).
  if (asset.storage.storage_type === "temporary") return { state: "failed", reason: "temporary result (no upload permission)" };
  if (asset.storage.public_id !== expectedPublicId) return { state: "failed", reason: "result stored under another public id" };
  return { state: "completed", modelId: asset.model?.id ?? null, credits: creditsUsed(parsed.data.limits) };
}

/** A result Cloudinary holds as a private image, with the facts we store on its Asset row. */
export type StoredResult = {
  publicId: string;
  cloudinaryAssetId: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
};

export type FinalizeResult =
  | { state: "ready"; result: StoredResult }
  /** No file at that public id, private or public. */
  | { state: "missing" }
  /** Cloudinary failed or answered oddly. Safe to try again. */
  | { state: "retry"; reason: string };

async function readImage(publicId: string, type: "authenticated" | "upload"): Promise<unknown | null> {
  try {
    return await withTimeout(
      sdk().api.resource(publicId, { resource_type: "image", type }),
      ADMIN_TIMEOUT_MS,
      "Admin API resource",
    );
  } catch (error) {
    if (httpCode(error) === 404) return null;
    throw error;
  }
}

/**
 * Make the image at `publicId` private and read its real size. Idempotent: if it's
 * already `authenticated` it's only read; if it's still the public `upload` the API
 * left (it ignores the preset's type), it's renamed first. Also how an unknown start
 * or the sweeper finds a result: `missing` means Cloudinary has nothing there.
 */
export async function finalizeResult(publicId: string): Promise<FinalizeResult> {
  try {
    let stored = await readImage(publicId, "authenticated");
    if (stored === null) {
      if ((await readImage(publicId, "upload")) === null) return { state: "missing" };
      // Same public id, new delivery type. overwrite:false: never replace pixels (invariant 6).
      await withTimeout(
        sdk().uploader.rename(publicId, publicId, {
          resource_type: "image",
          type: "upload",
          to_type: "authenticated",
          overwrite: false,
        }),
        ADMIN_TIMEOUT_MS,
        "rename to authenticated",
      );
      stored = await readImage(publicId, "authenticated");
      if (stored === null) return { state: "retry", reason: "renamed but not found" };
    }

    const image = StoredImage.safeParse(stored);
    if (!image.success || image.data.public_id !== publicId) return { state: "retry", reason: "unexpected stored image" };
    const { asset_id, format, bytes, width, height } = image.data;
    return { state: "ready", result: { publicId, cloudinaryAssetId: asset_id, format, bytes, width, height } };
  } catch (error) {
    return { state: "retry", reason: describe(error) };
  }
}
