/**
 * Asset row → what the UI shows. The one place that turns a stored public id into URLs.
 *
 * The data model stores ids, never URLs (a signed URL is a credential, and formats are
 * derived: *derive cheap, store expensive*). Real images are private Cloudinary assets,
 * shown only through URLs signed here per request (`lib/cloudinary/urls.ts`). The seed's
 * PLACEHOLDER ids (`sample/…`) still map to Unsplash photos until lesson 7 replaces them.
 */
import { signedPhotoUrl, signedRenditionUrl } from "@/lib/cloudinary/urls";
import type { AdFormat, ProductPhoto, Rendition } from "./types";
import { placeholderFor, PLACEHOLDER_PREFIX } from "./placeholders";

/** Just the columns this module reads. */
export type AssetRef = { publicId: string };

const SIZES: Record<AdFormat, { width: number; height: number }> = {
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "16:9": { width: 1920, height: 1080 },
};

const isPlaceholder = (asset: AssetRef) => asset.publicId.startsWith(PLACEHOLDER_PREFIX);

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

/** Every format of a finished ad, or null if its image can't be shown. */
export function toFormats(asset: AssetRef, name: string): Record<AdFormat, Rendition> | null {
  const rendition = isPlaceholder(asset) ? placeholderRendition(asset) : cloudinaryRendition(asset);
  if (!rendition) return null;
  return {
    "1:1": rendition("1:1", name),
    "4:5": rendition("4:5", name),
    "16:9": rendition("16:9", name),
  };
}

type RenditionFor = (format: AdFormat, name: string) => Rendition;

const fileName = (name: string, format: AdFormat) => `${name}-${format.replace(":", "x")}`;

/** Signed Cloudinary crops; the download URL serves a JPG attachment (`fl_attachment`). */
function cloudinaryRendition(asset: AssetRef): RenditionFor {
  return (format, name) => {
    const { width, height } = SIZES[format];
    return {
      url: signedRenditionUrl(asset.publicId, width, height),
      downloadUrl: signedRenditionUrl(asset.publicId, width, height, fileName(name, format)),
      width,
      height,
    };
  };
}

/* PLACEHOLDER (seeded dev chats). Delete with placeholders.ts in lesson 7. */

function unsplash(id: string) {
  return `https://images.unsplash.com/photo-${id}`;
}

/**
 * Display URLs stay bare (our image pattern allows no query string). Downloads crop on
 * Unsplash's side, and `dl` sends `Content-Disposition: attachment`.
 */
function placeholderRendition(asset: AssetRef): RenditionFor | null {
  const placeholder = placeholderFor(asset.publicId);
  if (!placeholder) return null;
  const url = unsplash(placeholder.unsplashId);
  return (format, name) => {
    const { width, height } = SIZES[format];
    return {
      url,
      width,
      height,
      downloadUrl: `${url}?w=${width}&h=${height}&fit=crop&crop=entropy&q=85&dl=${fileName(name, format)}.jpg`,
    };
  };
}
