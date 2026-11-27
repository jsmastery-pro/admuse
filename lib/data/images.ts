/**
 * Asset row → what the UI shows. The one place that turns a stored public id into URLs.
 *
 * The data model stores ids, never URLs (a signed URL is a credential, and formats are
 * derived: *derive cheap, store expensive*). Today the only ids are the seed's
 * PLACEHOLDER ids (`sample/…`), looked up in `placeholders.ts`. The Cloudinary lesson
 * replaces the body of `imageUrls()` with signed, cropped Cloudinary URLs; callers stay the same.
 */
import type { AdFormat, ProductPhoto, Rendition } from "./types";
import { placeholderFor } from "./placeholders";

/** Just the columns this module reads. */
export type AssetRef = { publicId: string };

const SIZES: Record<AdFormat, { width: number; height: number }> = {
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "16:9": { width: 1920, height: 1080 },
};

/** The display URL and alt text for an asset, or null when we can't show it. */
function imageUrls(asset: AssetRef): { url: string; alt: string } | null {
  const placeholder = placeholderFor(asset.publicId);
  if (!placeholder) return null; // Not a seeded id: shown as "image unavailable" until Cloudinary signs URLs.
  return { url: `https://images.unsplash.com/photo-${placeholder.unsplashId}`, alt: placeholder.alt };
}

/** A product photo (an upload), or null if it can't be shown. */
export function toProductPhoto(asset: AssetRef): ProductPhoto | null {
  return imageUrls(asset);
}

/** Alt text for an ad's result image. */
export function altFor(asset: AssetRef | null): string {
  return (asset && imageUrls(asset)?.alt) ?? "Ad not ready yet";
}

/**
 * Every format of a finished ad, or null if its image can't be shown.
 * Display URLs stay bare (our image pattern allows no query string). Downloads crop on
 * Unsplash's side, and `dl` sends `Content-Disposition: attachment`, like Cloudinary's
 * `fl_attachment` will.
 */
export function toFormats(asset: AssetRef, name: string): Record<AdFormat, Rendition> | null {
  const image = imageUrls(asset);
  if (!image) return null;

  const rendition = (format: AdFormat): Rendition => {
    const { width, height } = SIZES[format];
    const file = `${name}-${format.replace(":", "x")}.jpg`;
    return {
      url: image.url,
      width,
      height,
      downloadUrl: `${image.url}?w=${width}&h=${height}&fit=crop&crop=entropy&q=85&dl=${file}`,
    };
  };
  return { "1:1": rendition("1:1"), "4:5": rendition("4:5"), "16:9": rendition("16:9") };
}
