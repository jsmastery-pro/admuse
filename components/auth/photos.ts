/**
 * PLACEHOLDER photos from Unsplash (free licence) for the sign-in and sign-up pages
 * (plan 03). Picked to be unbranded and close in tone to the designs; replace them
 * with AdMuse's own product shots. Host allowed in next.config.ts.
 */
const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}`;

export type AuthPhoto = { src: string; alt: string };

export const authPhotos = {
  signUp: {
    src: unsplash("1792779575776-ed17670deddf"),
    alt: "Mint green over-ear headphones on a mint background",
  },
  signIn: {
    src: unsplash("1594125311687-3b1b3eafa9f4"),
    alt: "A clear glass perfume bottle on pale stone, leaves behind it",
  },
} satisfies Record<string, AuthPhoto>;
