/**
 * PLACEHOLDER photos from Unsplash (free licence) for the design-system page only.
 * Replace with real AdMuse imagery when we have it. Host allowed in next.config.ts.
 */
const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}`;

export const photos = {
  // PLACEHOLDER: the design shows a portrait with a clear visor on a blue background.
  hero: { src: unsplash("1637851496670-2bdc6c548d27"), alt: "Portrait of a woman resting her cheek on her hand" },
  // PLACEHOLDER: the design shows a clear "Lumière" bottle on pale mint.
  perfume: { src: unsplash("1458538977777-0549b2370168"), alt: "Clear perfume bottle on a soft beige surface" },
  // PLACEHOLDER
  lily: { src: unsplash("1501973931234-5ac2964cd94a"), alt: "A white lily in bloom" },
  // PLACEHOLDER
  silk: { src: unsplash("1619043518800-7f14be467dca"), alt: "Soft folds of white silk" },
  // PLACEHOLDER: stands in for the signed-in user's Clerk avatar.
  avatar: { src: unsplash("1624996658795-2930ad6e90aa"), alt: "Your profile photo" },
};
