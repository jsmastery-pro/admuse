/**
 * Our ad direction (plan 08): the one place that decides what we ask the image model.
 *
 * The user types a few words; we wrap them in a full art-direction brief, with one
 * creative direction per variation so the ads look different. `createChatWithPhoto`
 * saves the result on each Generation in the transaction that queues it, and the
 * runner sends that saved text unchanged ("record the request before you make it").
 *
 * Only server modules import this file; the browser sends only the user's words.
 * It has no imports, so `node --test` can load it directly.
 *
 * Changing a direction: never edit one in place. Add a new entry with the next version
 * (`studio-v2`) and point `ORDER` at it. Old keys stay, because saved rows name them
 * and the headline plan reads `headlineSpace(key)` for those rows.
 */

/** Where an ad keeps calm, empty space for the headline added later. */
export type HeadlineSpace = "top" | "left";

export type Direction = {
  /** Saved on `Generation.direction`. Lowercase words and a version: `studio-v1`. */
  key: string;
  scene: string;
  lighting: string;
  camera: string;
  /** Where the product sits, in words the model reads. */
  placement: string;
  headlineSpace: HeadlineSpace;
};

/** Every direction ever used, by key. Add to it; never edit or remove an entry. */
export const DIRECTIONS: Record<string, Direction> = {
  "studio-v1": {
    key: "studio-v1",
    scene: "a seamless studio backdrop in a soft colour that complements the product, on a smooth matching surface",
    lighting: "a large soft key light from the upper left with gentle fill and a soft natural shadow under the product",
    camera: "at product height, 85 mm lens look, the whole product sharp",
    placement: "centred in the lower half",
    headlineSpace: "top",
  },
  "lifestyle-v1": {
    key: "lifestyle-v1",
    scene: "a real, tasteful place where this product is naturally used, with a few relevant props",
    lighting: "warm natural window light from the side, soft shadows",
    camera: "a three-quarter view, 50 mm lens look, shallow depth of field with the background softly blurred",
    placement: "in the right half",
    headlineSpace: "left",
  },
  "bold-colour-v1": {
    key: "bold-colour-v1",
    scene: "a bold, saturated solid-colour backdrop and surface chosen to contrast with the product",
    lighting: "hard direct light that casts one crisp, defined shadow",
    camera: "slightly above, looking down at about 30 degrees",
    placement: "in the lower half, slightly right of centre",
    headlineSpace: "top",
  },
  "low-key-v1": {
    key: "low-key-v1",
    scene: "a deep, dark backdrop and a glossy dark surface with a subtle reflection",
    lighting: "low-key light with a rim light tracing the product's edges",
    camera: "a slightly low angle that makes the product look substantial",
    placement: "in the right half",
    headlineSpace: "left",
  },
};

/**
 * Which direction each variation gets: variation n → ORDER[n - 1]. The first two are the
 * most different from each other, because Free makes 2 variations.
 */
const ORDER = ["studio-v1", "lifestyle-v1", "bold-colour-v1", "low-key-v1"] as const;

/** Most variations one Generate can ask for. */
export const MAX_VARIATIONS = ORDER.length;

/** Our own cap on the whole prompt (Cloudinary documents none). Also a CHECK on `Generation.prompt`. */
export const SENT_PROMPT_MAX = 4000;

/** Must match the CHECK `Generation_direction_key`. */
export const DIRECTION_KEY = /^[a-z]+(-[a-z]+)*-v[0-9]+$/;

const SPACE_WORDS: Record<HeadlineSpace, string> = {
  top: "the top third of the frame",
  left: "the left 40 % of the frame",
};

/** The direction for variation `n`, counting from 1. Deterministic: a retry gets the same one. */
export function directionFor(variation: number): Direction {
  if (!Number.isInteger(variation) || variation < 1 || variation > MAX_VARIATIONS) {
    throw new Error(`variation must be 1 to ${MAX_VARIATIONS}`);
  }
  return DIRECTIONS[ORDER[variation - 1]];
}

/** Where a saved ad kept its headline space, or null for a key we don't know (or none). */
export function headlineSpace(key: string | null): HeadlineSpace | null {
  return key && Object.hasOwn(DIRECTIONS, key) ? DIRECTIONS[key].headlineSpace : null;
}

/**
 * The user's words, tidied: one line, no trailing full stops, and no `[1]`-style tokens,
 * so their text can never point at a reference image (only our frame does).
 */
export function cleanBrief(userWords: string): string {
  return userWords
    .replace(/\[(\d+)\]/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.\s]+$/, "");
}

/**
 * The full prompt for one variation. `[1]` is the first reference image: the product
 * photo. The brief sits near the start (models weigh early text more) and wins over the
 * direction's scene. Headlines are a free overlay later, so the image must carry no text.
 */
export function adPrompt(userWords: string, direction: Direction): string {
  const brief = cleanBrief(userWords);
  if (!brief) throw new Error("the brief is empty");
  const prompt = [
    "Advertising photograph of the product in [1].",
    `Brief: ${brief}.`,
    "Product: keep the product exactly as it appears in [1], with the same shape, proportions, colours, materials, label and printed text; do not redraw, restyle or re-letter it.",
    `Scene: ${direction.scene}; where the brief names a setting, mood, season or props, follow the brief instead.`,
    `Lighting: ${direction.lighting}.`,
    `Camera: ${direction.camera}.`,
    `Composition: the whole product in frame with room on every side, ${direction.placement}; ${SPACE_WORDS[direction.headlineSpace]} is calm and empty, kept free for a headline.`,
    "Finish: photorealistic premium commercial product photography, true-to-life colour, crisp focus on the product.",
    "No added text, letters, numbers, logos, watermarks, signs or price tags anywhere; only the product's own label.",
  ].join("\n");
  if (prompt.length > SENT_PROMPT_MAX) throw new Error(`prompt is over ${SENT_PROMPT_MAX} characters`);
  return prompt;
}
