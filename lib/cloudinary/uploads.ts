/**
 * Product photo uploads (plan 06): the browser uploads straight to Cloudinary,
 * but only where the server signed, and the server asks Cloudinary what was
 * stored before any row is saved.
 *
 * Principle: never trust the client; the one holding the secret decides.
 *  - `signUpload` picks every parameter itself: the path under the caller's workspace
 *    prefix (plan 19: a person's or a team's), `authenticated` (private), no overwrite, JPG/PNG/WebP only. The browser
 *    can't change any of them without breaking the signature.
 *  - `confirmUpload` refuses an id outside the caller's prefix without a network
 *    call, then reads the file's real type, format and size from the Admin API.
 *
 * Rejected: an upload preset. Every value here is server-chosen and signed, so a
 * preset adds no protection, and it would be one more Console setting to drift.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { UPLOAD_MAX_BYTES } from "@/lib/validation";
import type { ProductInsight } from "@/lib/actions/ad-direction";
import { credentials, describe, httpCode, sdk, withTimeout } from "./client";
import { readInsight } from "./vision";

/**
 * This account's folder mode (read with the Admin API: "fixed"). In fixed mode the
 * public id's path is the folder, so `users/<id>/uploads/<uuid>` lands in that folder
 * and `asset_folder` isn't sent. In dynamic mode it would be. `npm run check:uploads`
 * fails if the account and this constant disagree.
 */
export const FOLDER_MODE: "fixed" | "dynamic" = "fixed";

/** Cloudinary's names for the formats AGENTS.md allows (it reports JPEG as "jpg"). */
export const UPLOAD_FORMATS = ["jpg", "png", "webp"] as const;

const ADMIN_TIMEOUT_MS = 10_000;

/** Clerk ids are `user_` or `org_` plus letters and digits; anything else never reaches a path. */
const SafeWorkspaceId = z.string().regex(/^[A-Za-z0-9_]{1,64}$/);

/**
 * Where a workspace's photos live (plan 19): `users/<userId>/uploads` for a person's
 * Personal workspace (as before teams), `teams/<orgId>/uploads` for a team. The sweeper and
 * deletion work by this prefix.
 */
export function uploadFolder(workspaceId: string): string {
  const id = SafeWorkspaceId.parse(workspaceId);
  return id.startsWith("org_") ? `teams/${id}/uploads` : `users/${id}/uploads`;
}

/** Is this public id one `signUpload` could have made for this workspace? (No network.) */
export function isOwnUpload(workspaceId: string, publicId: string): boolean {
  const folder = `${uploadFolder(workspaceId)}/`;
  return publicId.startsWith(folder) && z.uuid().safeParse(publicId.slice(folder.length)).success;
}

/** What the browser posts to Cloudinary: the endpoint and the signed form fields. */
export type SignedUpload = { url: string; fields: Record<string, string> };

/** Sign one upload into this workspace. Local hashing only, no network call. Valid for 1 hour. */
export function signUpload(workspaceId: string): SignedUpload {
  const { cloudName, apiKey, apiSecret } = credentials();
  const folder = uploadFolder(workspaceId);

  // Every field except file, api_key and signature is signed (resource_type is in the URL).
  const params: Record<string, string> = {
    public_id: `${folder}/${randomUUID()}`,
    type: "authenticated",
    overwrite: "false",
    allowed_formats: UPLOAD_FORMATS.join(","),
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  if (FOLDER_MODE === "dynamic") params.asset_folder = folder;

  const signature = sdk().utils.api_sign_request(params, apiSecret);
  return {
    url: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    fields: { ...params, api_key: apiKey, signature },
  };
}

/** The Admin API's answer, checked at the boundary (invariant 9). Only these fields are kept. */
const StoredPhoto = z.object({
  asset_id: z.string().min(1),
  public_id: z.string(),
  resource_type: z.literal("image"),
  type: z.literal("authenticated"),
  format: z.enum(UPLOAD_FORMATS),
  bytes: z.number().int().positive().max(UPLOAD_MAX_BYTES),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** Context metadata; holds the cached product insight (plan 14), re-validated by `readInsight`. */
  context: z.unknown().optional(),
});

/** A photo Cloudinary confirmed, with the facts we store on its Asset row. */
export type ConfirmedPhoto = {
  publicId: string;
  cloudinaryAssetId: string;
  format: (typeof UPLOAD_FORMATS)[number];
  bytes: number;
  width: number;
  height: number;
  /** What AI Vision saw, if it was cached on the photo (plan 14). Not stored in our database. */
  insight?: ProductInsight | null;
};

export type ConfirmResult =
  | { ok: true; photo: ConfirmedPhoto }
  /** not_found: missing or not this user's (the same answer, invariant 1); invalid: wrong type, format or size; unavailable: Cloudinary failed or timed out. */
  | { ok: false; reason: "not_found" | "invalid" | "unavailable" };

/**
 * Is `publicId` this user's private product photo? Asks Cloudinary, never the browser:
 * size, format and asset id come from the Admin API's answer.
 */
export async function confirmUpload(workspaceId: string, publicId: string): Promise<ConfirmResult> {
  if (!isOwnUpload(workspaceId, publicId)) return { ok: false, reason: "not_found" };

  let answer: unknown;
  try {
    answer = await withTimeout(
      sdk().api.resource(publicId, { resource_type: "image", type: "authenticated", context: true }),
      ADMIN_TIMEOUT_MS,
      "Admin API resource",
    );
  } catch (error) {
    // 404: no authenticated image with this id (never uploaded, or uploaded some other way).
    if (httpCode(error) === 404) return { ok: false, reason: "not_found" };
    console.error(`[uploads] confirm ${publicId}: ${describe(error)}`);
    return { ok: false, reason: "unavailable" };
  }

  const stored = StoredPhoto.safeParse(answer);
  if (!stored.success || stored.data.public_id !== publicId) return { ok: false, reason: "invalid" };

  const { asset_id, format, bytes, width, height, context } = stored.data;
  return {
    ok: true,
    photo: { publicId, cloudinaryAssetId: asset_id, format, bytes, width, height, insight: readInsight(context) },
  };
}

/** The account's folder mode, as Cloudinary reports it (for `check:uploads`). */
export async function readFolderMode(): Promise<string | undefined> {
  const config = await withTimeout(sdk().api.config({ settings: true }), ADMIN_TIMEOUT_MS, "Admin API config");
  return (config as { settings?: { folder_mode?: string } }).settings?.folder_mode;
}
