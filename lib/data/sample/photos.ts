/**
 * PLACEHOLDER photos from Unsplash (free licence) for the sample studio data.
 * Picked to be unbranded, or nearly so. They stand in for uploads and AI results
 * until Cloudinary serves real ones. Host allowed in next.config.ts. See plan 02.
 */
import type { AdFormat, ProductPhoto, Rendition } from "../types";

const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}`;

const SIZES: Record<AdFormat, { width: number; height: number }> = {
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "16:9": { width: 1920, height: 1080 },
};

/**
 * Sample renditions. Display URLs stay bare, because our image pattern allows
 * no query string. Downloads crop on Unsplash's side (imgix), and `dl` sends
 * `Content-Disposition: attachment`, much like Cloudinary's `fl_attachment` later.
 */
export function sampleFormats(photoId: string, name: string): Record<AdFormat, Rendition> {
  const url = unsplash(photoId);
  const rendition = (format: AdFormat): Rendition => {
    const { width, height } = SIZES[format];
    const file = `${name}-${format.replace(":", "x")}.jpg`;
    return {
      url,
      width,
      height,
      downloadUrl: `${url}?w=${width}&h=${height}&fit=crop&crop=entropy&q=85&dl=${file}`,
    };
  };
  return { "1:1": rendition("1:1"), "4:5": rendition("4:5"), "16:9": rendition("16:9") };
}

const photo = (id: string, alt: string): ProductPhoto => ({ url: unsplash(id), alt });

// PLACEHOLDER product shots (what a user would upload).
export const products = {
  perfume: photo("1458538977777-0549b2370168", "Pale pink perfume bottle on a cream surface"),
  sneaker: photo("1525966222134-fcfa99b8ae77", "Burgundy canvas sneaker against yellow"),
  headphones: photo("1546435770-a3e426bf472b", "Grey over-ear headphones on white"),
  skincare: photo("1617897903246-719242758050", "Serum dropper bottle on a wooden tray with eucalyptus"),
  coffee: photo("1514432324607-a09d9b4aefdd", "Black coffee in a white cup, seen from above"),
};

// PLACEHOLDER ad results (what Cloudinary would generate).
export const results = {
  perfumeSilk: { id: "1588405748880-12d1d2a59f75", alt: "Amber perfume bottle lit on white silk" },
  perfumeStone: { id: "1608528577891-eb055944f2e7", alt: "Red perfume bottle on weathered stone" },
  perfumePetals: { id: "1557170334-a9632e77c6e4", alt: "Faceted perfume bottles on dark velvet" },
  skincareFlatlay: { id: "1612817288484-6f916006741a", alt: "Skincare bottles among river stones and greenery" },
  coffeeLatte: { id: "1509042239860-f550ce710b93", alt: "Latte art cups among potted plants" },
  coffeeShare: { id: "1495474472287-4d71bcdd2085", alt: "Hands holding three coffees over a table" },
};
