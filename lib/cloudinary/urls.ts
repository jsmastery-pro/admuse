/**
 * Signed delivery URLs. Every image is `authenticated` and strict transformations
 * are on, so the browser can only load a URL whose transformation the server
 * signed: each URL is a capability for one transformation of one image.
 *
 * The signature (`s--…--` in the path) is a local hash with the API secret, no
 * network call. URLs are deterministic, so Cloudinary and browsers cache them.
 * They don't expire (expiring token URLs are a premium feature): only render them
 * to the image's owner. Callers: `lib/data/images.ts`, nothing else.
 */
import { sdk } from "./client";

type Transformation = Record<string, string | number>;

function signed(publicId: string, transformation: Transformation[], format?: string): string {
  return sdk().url(publicId, {
    type: "authenticated",
    sign_url: true,
    secure: true,
    transformation,
    ...(format ? { format } : {}),
  });
}

/** A product photo for display: at most 800 px wide, best format and quality for the browser. */
export function signedPhotoUrl(publicId: string): string {
  return signed(publicId, [{ crop: "limit", width: 800 }, { fetch_format: "auto", quality: "auto" }]);
}

/**
 * An ad cropped to one format. `g_auto` keeps the subject in frame. Results are
 * stored assets, so `f_auto` here never re-runs AI (AGENTS.md: double billing).
 * With `downloadName`, the URL serves a JPG as an attachment with that file name.
 */
export function signedRenditionUrl(publicId: string, width: number, height: number, downloadName?: string): string {
  const crop: Transformation = { crop: "fill", gravity: "auto", width, height };
  if (downloadName) return signed(publicId, [crop, { quality: "auto", flags: `attachment:${downloadName}` }], "jpg");
  return signed(publicId, [crop, { fetch_format: "auto", quality: "auto" }]);
}
