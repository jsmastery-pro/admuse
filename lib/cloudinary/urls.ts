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
import { createHash } from "node:crypto";
import type { HeadlineSpace } from "@/lib/actions/ad-direction";
import { credentials, sdk } from "./client";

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

/* Renditions with a headline (plan 10) */

/** Our public ids: `generations/<uuid>`, `users/<id>/uploads/<uuid>`. Nothing that needs escaping. */
const SAFE_PUBLIC_ID = /^[A-Za-z0-9_\-/]+$/;

/**
 * Sign a transformation we wrote ourselves. Cloudinary decodes the URL path once and checks
 * the signature against *that*, so we sign `decodeURIComponent(transformation)` and put the
 * encoded form in the URL. The SDK signs the encoded form instead, which Cloudinary refuses
 * (401) for any text layer: proven by `npm run probe:headline`.
 * Same hash as the SDK: SHA-1 of `<transformation>/<public id>` + secret, 8 URL-safe base64 characters.
 */
function signTransformation(publicId: string, transformation: string, extension?: string): string {
  if (!SAFE_PUBLIC_ID.test(publicId)) throw new Error("unexpected public id");
  const { cloudName, apiSecret } = credentials();
  const source = extension ? `${publicId}.${extension}` : publicId;
  const hash = createHash("sha1")
    .update(`${decodeURIComponent(transformation)}/${source}${apiSecret}`)
    .digest("base64");
  const signature = hash.slice(0, 8).replace(/\//g, "_").replace(/\+/g, "-");
  return `https://res.cloudinary.com/${cloudName}/image/authenticated/s--${signature}--/${transformation}/${source}`;
}

/**
 * A text layer's words, URL-encoded, with `,` `/` and `%` encoded twice (Cloudinary docs,
 * "Text layer options": otherwise they read as a parameter, a component or an escape).
 * Callers pass a headline `checkHeadline` accepted.
 */
function encodeLayerText(text: string): string {
  return encodeURIComponent(text.replace(/[,/%]/g, (c) => encodeURIComponent(c)))
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29");
}

/** Our `ink` and `cream` tokens (app/globals.css), as Cloudinary colours: a URL can't read CSS variables. */
const INK = "rgb:0b0f1a";
const CREAM = "rgb:faf6ed";
/** Our display face, through Cloudinary's Google font syntax (case-sensitive, numeric weight). */
const FONT = "Chakra%20Petch@google";

export type Headline = { text: string; space: HeadlineSpace };

/**
 * The headline as a layer: ink Chakra Petch 700 on a cream label with a thin ink border,
 * in the space the ad's direction kept calm (top band or left column). Sizes follow the
 * frame's short side, so 1:1, 4:5 and 16:9 look alike (70 px type at 1080).
 * `c_fit` with a pixel width is the only way a text layer wraps (docs).
 */
function headlineLayer({ text, space }: Headline, width: number, height: number): string {
  const short = Math.min(width, height);
  const wide = width > height;
  const size = Math.round(short * 0.065);
  const padding = Math.round(short * 0.022);
  const line = Math.max(2, Math.round(short / 360));
  const top = space === "top";
  const wrap = Math.round(width * (top ? (wide ? 0.6 : 0.84) : wide ? 0.3 : 0.36));
  const align = top ? "center" : "left";
  const place = top
    ? `g_north,y_${Math.round(height * 0.06)}`
    : `g_north_west,x_${Math.round(width * 0.06)},y_${Math.round(height * 0.08)}`;
  return [
    `co_${INK},b_${CREAM},c_fit,w_${wrap},l_text:${FONT}_${size}_700_${align}:${encodeLayerText(text)}`,
    `bo_${padding}px_solid_${CREAM}`,
    `bo_${line}px_solid_${INK}`,
    `fl_layer_apply,${place}`,
  ].join("/");
}

export type RenditionSpec = {
  width: number;
  height: number;
  headline: Headline | null;
  /** Serve a JPG as an attachment with this file name (`a-z0-9-` only, no extension). */
  download?: string;
};

/**
 * One format of a stored image: a smart crop (`c_fill,g_auto` keeps the product in frame),
 * then the headline drawn on top, so a crop can never cut it. The image is always a stored
 * asset (an ad, or a 16:9 fill), so `f_auto` here never re-runs AI (AGENTS.md: double billing).
 */
export function signedRenditionUrl(publicId: string, { width, height, headline, download }: RenditionSpec): string {
  const parts = [`c_fill,g_auto,w_${width},h_${height}`];
  if (headline) parts.push(headlineLayer(headline, width, height));
  if (download !== undefined) {
    if (!/^[a-z0-9-]{1,100}$/.test(download)) throw new Error("unexpected download name");
    parts.push(`fl_attachment:${download},q_auto`);
    return signTransformation(publicId, parts.join("/"), "jpg");
  }
  parts.push("f_auto", "q_auto");
  return signTransformation(publicId, parts.join("/"));
}
