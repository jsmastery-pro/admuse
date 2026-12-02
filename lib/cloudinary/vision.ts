/**
 * Product insight (plan 14): Cloudinary AI Vision reads the uploaded photo once, and the
 * result is cached on the photo itself as context metadata.
 *
 * API: `POST /v2/analysis/<cloud>/analyze/ai_vision_general` (Analyze API, Public Beta),
 * Basic auth, `{ source: { asset_id }, prompts: [one prompt] }`. The prompt carries a JSON
 * Schema in a ```json fence, the documented way to get a structured answer back in
 * `data.analysis.responses[0].value`. https://cloudinary.com/documentation/cloudinary_ai_vision_addon
 *
 * Rules this module keeps:
 *  - Every call has a timeout (invariant 10); describe is never retried automatically.
 *  - Every answer is validated with zod (invariant 9), then `cleanInsight` decides which
 *    words may reach a prompt (plan 08's drawn-words lesson).
 *  - Nothing here is required: callers treat any failure as "no insight" and fall back.
 */
import { z } from "zod";
import { cleanInsight, INSIGHT_CATEGORIES, type ProductInsight } from "@/lib/actions/ad-direction";
import { credentials, describe, sdk, withTimeout } from "./client";

const VISION_TIMEOUT_MS = 20_000;
const ADMIN_TIMEOUT_MS = 10_000;

/** The context key on an upload that holds its insight (JSON, `{"v":1,…}`). */
export const INSIGHT_CONTEXT_KEY = "admuse_insight";
const INSIGHT_VERSION = 1;

/** What we ask for. Versioned with `INSIGHT_VERSION`: a change of wording is a new version. */
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["product", "category", "colours", "materials", "lifestyleSetting", "backdropColour", "ideas"],
  properties: {
    product: {
      type: "string",
      description: "What the product is, in under 12 words: its type, main colour, material and one distinctive shape detail. No brand names, no text.",
    },
    category: { type: "string", enum: [...INSIGHT_CATEGORIES], description: "The closest product category." },
    colours: { type: "array", items: { type: "string" }, maxItems: 4, description: "The product's main colours, one or two words each." },
    materials: { type: "array", items: { type: "string" }, maxItems: 4, description: "What the product looks made of, one or two words each." },
    lifestyleSetting: {
      type: "string",
      description: "One specific, tasteful real place where this product is naturally used, in under 16 words, with no people.",
    },
    backdropColour: { type: "string", description: "One bold colour, one to three words, that would contrast well with the product." },
    ideas: {
      type: "array",
      items: { type: "string" },
      minItems: 3,
      maxItems: 3,
      description: "Three different short ad themes for this product, two to four words each, like a mood, a season or a place.",
    },
  },
} as const;

const VISION_PROMPT = [
  "This is a product photo that will be turned into an advertisement.",
  "Describe only the product: its shape, colours and materials, and suggest where and how it could be advertised.",
  "Never quote, transcribe or mention any writing, label, logo or brand name on the product.",
  "Answer only with JSON that matches this schema:",
  "```json",
  JSON.stringify(SCHEMA),
  "```",
].join("\n");

/* Responses, checked at the boundary */

const Quota = z.object({ type: z.string(), used_by_request: z.number().nullish(), remaining: z.number().nullish(), limit: z.number().nullish() });

const VisionEnvelope = z.object({
  data: z.object({ analysis: z.object({ responses: z.array(z.object({ value: z.string() })).min(1) }) }),
  limits: z.object({ addons_quota: z.array(Quota).optional(), usage: z.object({ count: z.number() }).optional() }).optional(),
});

const RawInsightSchema = z.object({
  product: z.string().max(400),
  category: z.string().max(40),
  colours: z.array(z.string().max(80)).max(12),
  materials: z.array(z.string().max(80)).max(12),
  lifestyleSetting: z.string().max(600),
  backdropColour: z.string().max(120),
  ideas: z.array(z.string().max(120)).max(12),
});

/** The cached form: a version, then the cleaned fields. Re-cleaned on read (it's still input). */
const CachedInsight = RawInsightSchema.extend({ v: z.literal(INSIGHT_VERSION) });

export type VisionResult =
  | { ok: true; insight: ProductInsight; tokens: number | null; quota: z.infer<typeof Quota> | null }
  | { ok: false; reason: string };

/** The model's JSON, with or without a ```json fence around it. */
function parseAnswer(value: string): unknown {
  const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/);
  return JSON.parse((fenced ? fenced[1] : value).trim());
}

/**
 * Ask AI Vision what the product in this asset is. One call, 20 s timeout, never repeated
 * here. `assetId` is Cloudinary's immutable `asset_id` of the caller's own upload.
 */
export async function describeProduct(assetId: string): Promise<VisionResult> {
  const { cloudName, apiKey, apiSecret } = credentials();
  let response: Response;
  try {
    response = await fetch(`https://api.cloudinary.com/v2/analysis/${cloudName}/analyze/ai_vision_general`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ source: { asset_id: assetId }, prompts: [VISION_PROMPT] }),
      signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
    });
  } catch (error) {
    return { ok: false, reason: `request failed: ${describe(error)}` };
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (body as { error?: { message?: unknown } } | null)?.error?.message;
    return { ok: false, reason: `HTTP ${response.status}${typeof message === "string" ? `: ${message.slice(0, 200)}` : ""}` };
  }
  const envelope = VisionEnvelope.safeParse(body);
  if (!envelope.success) return { ok: false, reason: "unexpected response shape" };

  let raw: unknown;
  try {
    raw = parseAnswer(envelope.data.data.analysis.responses[0].value);
  } catch {
    return { ok: false, reason: "the answer wasn't JSON" };
  }
  const parsed = RawInsightSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "the answer didn't match the schema" };
  const insight = cleanInsight(parsed.data);
  if (!insight) return { ok: false, reason: "no usable product description" };

  const limits = envelope.data.limits;
  return {
    ok: true,
    insight,
    tokens: limits?.usage?.count ?? null,
    quota: limits?.addons_quota?.find((q) => q.type === "ai_vision") ?? null,
  };
}

/** The insight cached on an upload, from the Admin API's `context`, or null. */
export function readInsight(context: unknown): ProductInsight | null {
  const value = (context as { custom?: Record<string, unknown> } | null | undefined)?.custom?.[INSIGHT_CONTEXT_KEY];
  if (typeof value !== "string") return null;
  try {
    const cached = CachedInsight.safeParse(JSON.parse(value));
    return cached.success ? cleanInsight(cached.data) : null;
  } catch {
    return null;
  }
}

/**
 * Cache the insight on the upload (Admin API `update`, context only). Safe to repeat: the
 * same insight writes the same value. Only the server can write it: upload params are
 * server-signed and don't include `context`.
 */
export async function saveInsight(publicId: string, insight: ProductInsight): Promise<boolean> {
  try {
    await withTimeout(
      sdk().api.update(publicId, {
        type: "authenticated",
        resource_type: "image",
        context: { [INSIGHT_CONTEXT_KEY]: JSON.stringify({ v: INSIGHT_VERSION, ...insight }) },
      }),
      ADMIN_TIMEOUT_MS,
      "Admin API update context",
    );
    return true;
  } catch (error) {
    console.error(`[vision] couldn't cache the insight on ${publicId}: ${describe(error)}`);
    return false;
  }
}

/**
 * While AI Vision answers "no subscription" (the add-on is off) or refuses our key, skip it
 * for 10 minutes instead of adding a failing call to every upload and Generate.
 * Per server process; a restart simply tries again.
 */
const PAUSE_MS = 10 * 60_000;
let pausedUntil = 0;

/**
 * The photo's insight: the cached one, or one fresh AI Vision call that is then cached.
 * Null on any failure; callers carry on without it (Generate uses `-v2`).
 */
export async function ensureInsight(photo: { publicId: string; cloudinaryAssetId: string; insight?: ProductInsight | null }): Promise<ProductInsight | null> {
  if (photo.insight) return photo.insight;
  if (Date.now() < pausedUntil) return null;

  const result = await describeProduct(photo.cloudinaryAssetId);
  if (!result.ok) {
    if (/^HTTP 40[13]/.test(result.reason)) pausedUntil = Date.now() + PAUSE_MS;
    console.warn(`[vision] ${photo.publicId}: ${result.reason}`);
    return null;
  }
  const quota = result.quota ? ` · quota ${result.quota.remaining ?? "?"} of ${result.quota.limit ?? "?"} left` : "";
  console.info(`[vision] ${photo.publicId}: ${result.tokens ?? "?"} tokens${quota}`);
  await saveInsight(photo.publicId, result.insight);
  return result.insight;
}
