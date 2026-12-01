/**
 * Asset row → what the UI shows. The one place that turns a stored public id into URLs.
 *
 * The data model stores ids, never URLs (a signed URL is a credential, and formats are
 * derived: *derive cheap, store expensive*). Real images are private Cloudinary assets,
 * shown only through URLs signed here per request (`lib/cloudinary/urls.ts`). The seed's
 * PLACEHOLDER ids (`sample/…`) still map to Unsplash photos until a cleanup plan.
 *
 * Plan 10: every format of an ad is a smart crop with its headline drawn on top; 16:9 is
 * a crop of the version's stored generative fill, so it exists only once that fill does.
 * Downloads go through `/api/ads/<id>/download`, which names the file and redirects here.
 */
import { signedPhotoUrl, signedRenditionUrl } from "@/lib/cloudinary/urls";
import { headlineSpace } from "@/lib/actions/ad-direction";
import type { AdFormat, Formats, ProductPhoto, Rendition } from "./types";
import { placeholderFor, PLACEHOLDER_PREFIX } from "./placeholders";

/** Just the columns this module reads. */
export type AssetRef = { publicId: string };

/** A finished ad, as `toFormats` and the download route need it. */
export type AdImage = {
  /** The ad's id (its job's id): names its download route. */
  adId: string;
  publicId: string;
  headline: string | null;
  /** The job's direction key: where the headline goes (top or left). */
  direction: string | null;
  /** The version's stored 16:9 fill, once it succeeded. */
  fillPublicId: string | null;
};

/** On-screen size of each format (the studio's preview). */
const SIZES: Record<AdFormat, { width: number; height: number }> = {
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "16:9": { width: 1920, height: 1080 },
};

/**
 * Download sizes (plan 12). HD (Pro's `hd_download`) is the most the stored pixels allow:
 * results are about 1536×2048 and a 16:9 fill is 1920×1080. Standard is Free's. Both are
 * signed crops: 0 generations, nothing stored.
 */
const DOWNLOAD_SIZES: Record<"standard" | "hd", Record<AdFormat, { width: number; height: number }>> = {
  standard: {
    "1:1": { width: 1080, height: 1080 },
    "4:5": { width: 1080, height: 1350 },
    "16:9": { width: 1280, height: 720 },
  },
  hd: {
    "1:1": { width: 1536, height: 1536 },
    "4:5": { width: 1536, height: 1920 },
    "16:9": { width: 1920, height: 1080 },
  },
};

export const isPlaceholder = (asset: AssetRef) => asset.publicId.startsWith(PLACEHOLDER_PREFIX);

/** A product photo (an upload), or null if it can't be shown. */
export function toProductPhoto(asset: AssetRef): ProductPhoto | null {
  if (isPlaceholder(asset)) {
    const placeholder = placeholderFor(asset.publicId);
    return placeholder ? { url: unsplash(placeholder.unsplashId), alt: placeholder.alt } : null;
  }
  return { url: signedPhotoUrl(asset.publicId), alt: "Your product photo" };
}

/** Alt text for an ad's result image. */
export function altFor(asset: AssetRef | null): string {
  if (!asset) return "Ad not ready yet";
  if (isPlaceholder(asset)) return placeholderFor(asset.publicId)?.alt ?? "Ad not ready yet";
  return "Ad made from your product photo";
}

/** `4:5` → `4x5`, as in the download route's query and the file name. */
export const formatParam = (format: AdFormat) => format.replace(":", "x");

function downloadPath(adId: string, format: AdFormat): string {
  return `/api/ads/${encodeURIComponent(adId)}/download?format=${formatParam(format)}`;
}

/** Every format of a finished ad, or null if its image can't be shown. */
export function toFormats(image: AdImage): Formats | null {
  const url = displayUrl(image);
  if (!url) return null;
  const rendition = (format: AdFormat): Rendition => ({ ...SIZES[format], url: url(format), downloadUrl: downloadPath(image.adId, format) });
  // Sample ads have no fill: their 16:9 stays an Unsplash crop.
  const wide = isPlaceholder(image) || image.fillPublicId ? rendition("16:9") : null;
  return { "1:1": rendition("1:1"), "4:5": rendition("4:5"), "16:9": wide };
}

/**
 * Where a download of one format goes: a signed Cloudinary URL that serves a named JPG
 * attachment, headline included, at the standard or HD size (plan 12).
 * Null when that format doesn't exist (16:9 before its fill).
 */
export function downloadTarget(image: AdImage, format: AdFormat, fileName: string, hd: boolean): string | null {
  const { width, height } = DOWNLOAD_SIZES[hd ? "hd" : "standard"][format];
  if (isPlaceholder(image)) {
    const placeholder = placeholderFor(image.publicId);
    if (!placeholder) return null;
    // Unsplash crops on its side, and `dl` sends `Content-Disposition: attachment`.
    return `${unsplash(placeholder.unsplashId)}?w=${width}&h=${height}&fit=crop&crop=entropy&q=85&dl=${fileName}.jpg`;
  }
  const source = sourceFor(image, format);
  return source ? signedRenditionUrl(source, { width, height, headline: headlineOf(image), download: fileName }) : null;
}

/** The stored image a format is cut from: the ad, or for 16:9 its fill. */
function sourceFor(image: AdImage, format: AdFormat): string | null {
  return format === "16:9" ? image.fillPublicId : image.publicId;
}

function headlineOf(image: AdImage) {
  // Edits inherit their source's direction (plan 09); no known direction → the top band.
  return image.headline ? { text: image.headline, space: headlineSpace(image.direction) ?? "top" } : null;
}

/** Display URLs per format, or null if the image can't be shown. */
function displayUrl(image: AdImage): ((format: AdFormat) => string) | null {
  if (isPlaceholder(image)) {
    const placeholder = placeholderFor(image.publicId);
    // Bare: our image pattern allows no query string; the frame crops it with object-cover.
    return placeholder ? () => unsplash(placeholder.unsplashId) : null;
  }
  const headline = headlineOf(image);
  return (format) => signedRenditionUrl(sourceFor(image, format) ?? image.publicId, { ...SIZES[format], headline });
}

/* PLACEHOLDER (seeded dev chats). Delete with placeholders.ts. */

function unsplash(id: string) {
  return `https://images.unsplash.com/photo-${id}`;
}
