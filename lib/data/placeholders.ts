/**
 * PLACEHOLDER images for the seeded development chats (plan 05), until Cloudinary
 * serves real ones (lessons 6–7). Unsplash photos, free licence, picked to be
 * unbranded. Host allowed in next.config.ts.
 *
 * Seeded Assets store a placeholder public id, `sample/<account>/<name>`, never a URL
 * (the data model stores ids and signs URLs on read). `lib/data/images.ts` looks
 * the name up here. Delete this file when images.ts signs Cloudinary URLs.
 */

export type Placeholder = { unsplashId: string; alt: string };

/** What a user would upload. */
export const PLACEHOLDER_PRODUCTS = {
  perfume: { unsplashId: "1458538977777-0549b2370168", alt: "Pale pink perfume bottle on a cream surface" },
  sneaker: { unsplashId: "1525966222134-fcfa99b8ae77", alt: "Burgundy canvas sneaker against yellow" },
  headphones: { unsplashId: "1546435770-a3e426bf472b", alt: "Grey over-ear headphones on white" },
  skincare: { unsplashId: "1617897903246-719242758050", alt: "Serum dropper bottle on a wooden tray with eucalyptus" },
  coffee: { unsplashId: "1514432324607-a09d9b4aefdd", alt: "Black coffee in a white cup, seen from above" },
} satisfies Record<string, Placeholder>;

/** What Cloudinary would generate. */
export const PLACEHOLDER_RESULTS = {
  "perfume-silk": { unsplashId: "1588405748880-12d1d2a59f75", alt: "Amber perfume bottle lit on white silk" },
  "perfume-stone": { unsplashId: "1608528577891-eb055944f2e7", alt: "Red perfume bottle on weathered stone" },
  "perfume-petals": { unsplashId: "1557170334-a9632e77c6e4", alt: "Faceted perfume bottles on dark velvet" },
  "skincare-flatlay": { unsplashId: "1612817288484-6f916006741a", alt: "Skincare bottles among river stones and greenery" },
  "coffee-latte": { unsplashId: "1509042239860-f550ce710b93", alt: "Latte art cups among potted plants" },
  "coffee-share": { unsplashId: "1495474472287-4d71bcdd2085", alt: "Hands holding three coffees over a table" },
} satisfies Record<string, Placeholder>;

export type PlaceholderName = keyof typeof PLACEHOLDER_PRODUCTS | keyof typeof PLACEHOLDER_RESULTS;

const ALL: Record<string, Placeholder> = { ...PLACEHOLDER_PRODUCTS, ...PLACEHOLDER_RESULTS };

export const PLACEHOLDER_PREFIX = "sample/";

/** The placeholder a seeded public id stands for, or null for any other id. */
export function placeholderFor(publicId: string): Placeholder | null {
  if (!publicId.startsWith(PLACEHOLDER_PREFIX)) return null;
  const name = publicId.slice(publicId.lastIndexOf("/") + 1);
  return Object.hasOwn(ALL, name) ? ALL[name] : null;
}
