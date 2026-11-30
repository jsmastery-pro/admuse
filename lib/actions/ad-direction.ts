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
 * One rule: a key always makes the same words (apart from the brief). So never edit a
 * direction or a frame in place. Add a new frame or a new direction with the next
 * version (`studio-v3`), point `ORDER` at it, and leave the old entries alone: saved
 * rows name them, and the headline plan reads `headlineSpace(key)` for those rows.
 */

/** Where an ad keeps calm, empty space for the headline added later. */
export type HeadlineSpace = "top" | "left";

export type Direction = {
  /** Saved on `Generation.direction`. Lowercase words and a version: `studio-v2`. */
  key: string;
  /** Which frame wraps it (see `FRAMES`). */
  frame: FrameVersion;
  scene: string;
  lighting: string;
  camera: string;
  /** Where the product sits, in words the model reads. */
  placement: string;
  headlineSpace: HeadlineSpace;
};

type FrameParts = { brief: string; direction: Direction; space: string };

/**
 * The lines around a direction. Never edited once used.
 *
 * Frame 2 exists because frame 1's real check (plan 08) showed the economy model
 * *drawing* the words we used to forbid text: a sneaker got a tag reading "Keep" and
 * an invented badge. So frame 2 never says "keep", "label", "printed text" or
 * "re-letter", and states the no-text rule as a property of a clean image.
 */
const FRAMES = {
  1: ({ brief, direction, space }: FrameParts) => [
    "Advertising photograph of the product in [1].",
    `Brief: ${brief}.`,
    "Product: keep the product exactly as it appears in [1], with the same shape, proportions, colours, materials, label and printed text; do not redraw, restyle or re-letter it.",
    `Scene: ${direction.scene}; where the brief names a setting, mood, season or props, follow the brief instead.`,
    `Lighting: ${direction.lighting}.`,
    `Camera: ${direction.camera}.`,
    `Composition: the whole product in frame with room on every side, ${direction.placement}; ${space} is calm and empty, kept free for a headline.`,
    "Finish: photorealistic premium commercial product photography, true-to-life colour, crisp focus on the product.",
    "No added text, letters, numbers, logos, watermarks, signs or price tags anywhere; only the product's own label.",
  ],
  2: ({ brief, direction, space }: FrameParts) => [
    "Advertising photograph of the product in [1].",
    `Brief: ${brief}.`,
    "Product: the product must look identical to [1]: same shape, proportions, colours, materials and markings, nothing added to it.",
    `Scene: ${direction.scene}; where the brief names a setting, mood, season or props, follow the brief instead.`,
    `Lighting: ${direction.lighting}.`,
    `Camera: ${direction.camera}.`,
    `Composition: the whole product in frame with room on every side, ${direction.placement}; ${space} is calm and empty, kept free for a headline.`,
    "Finish: photorealistic premium commercial product photography, true-to-life colour, crisp focus on the product.",
    "The image is clean: no writing, lettering, captions, logos, badges or watermarks are added anywhere, on the product or around it.",
  ],
} as const;

type FrameVersion = keyof typeof FRAMES;

const STUDIO = {
  lighting: "a large soft key light from the upper left with gentle fill and a soft natural shadow under the product",
  camera: "at product height, 85 mm lens look, the whole product sharp",
  placement: "centred in the lower half",
  headlineSpace: "top",
} as const;

const LIFESTYLE = {
  scene: "a real, tasteful place where this product is naturally used, with a few relevant props",
  lighting: "warm natural window light from the side, soft shadows",
  camera: "a three-quarter view, 50 mm lens look, shallow depth of field with the background softly blurred",
  placement: "in the right half",
  headlineSpace: "left",
} as const;

const BOLD_COLOUR = {
  scene: "a bold, saturated solid-colour backdrop and surface chosen to contrast with the product",
  lighting: "hard direct light that casts one crisp, defined shadow",
  camera: "slightly above, looking down at about 30 degrees",
  placement: "in the lower half, slightly right of centre",
  headlineSpace: "top",
} as const;

const LOW_KEY = {
  scene: "a deep, dark backdrop and a glossy dark surface with a subtle reflection",
  lighting: "low-key light with a rim light tracing the product's edges",
  camera: "a slightly low angle that makes the product look substantial",
  placement: "in the right half",
  headlineSpace: "left",
} as const;

/** Every direction ever used, by key. Add to it; never edit or remove an entry. */
export const DIRECTIONS: Record<string, Direction> = {
  // v1: frame 1. Kept for rows saved during plan 08's first real check.
  "studio-v1": {
    key: "studio-v1",
    frame: 1,
    ...STUDIO,
    scene: "a seamless studio backdrop in a soft colour that complements the product, on a smooth matching surface",
  },
  "lifestyle-v1": { key: "lifestyle-v1", frame: 1, ...LIFESTYLE },
  "bold-colour-v1": { key: "bold-colour-v1", frame: 1, ...BOLD_COLOUR },
  "low-key-v1": { key: "low-key-v1", frame: 1, ...LOW_KEY },

  // v2: frame 2, and a studio scene that doesn't say "studio" (v1 drew a light on a stand).
  "studio-v2": {
    key: "studio-v2",
    frame: 2,
    ...STUDIO,
    scene: "a seamless plain paper backdrop in a soft colour that complements the product, curving into a smooth matching surface; no lights, stands or equipment in view",
  },
  "lifestyle-v2": { key: "lifestyle-v2", frame: 2, ...LIFESTYLE },
  "bold-colour-v2": { key: "bold-colour-v2", frame: 2, ...BOLD_COLOUR },
  "low-key-v2": { key: "low-key-v2", frame: 2, ...LOW_KEY },
};

/**
 * Which direction each variation gets: variation n → ORDER[n - 1]. The first two are the
 * most different from each other, because Free makes 2 variations.
 */
const ORDER = ["studio-v2", "lifestyle-v2", "bold-colour-v2", "low-key-v2"] as const;

/** Most variations one Generate can ask for. */
export const MAX_VARIATIONS = ORDER.length;

/** Our own cap on the whole prompt (Cloudinary documents none). Also the CHECK `Generation_prompt_length`. */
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
  const space = SPACE_WORDS[direction.headlineSpace];
  const prompt = FRAMES[direction.frame]({ brief, direction, space }).join("\n");
  if (prompt.length > SENT_PROMPT_MAX) throw new Error(`prompt is over ${SENT_PROMPT_MAX} characters`);
  return prompt;
}

/* Edits (plan 09): the requests for Edit, Background and Remove. Same rule as above:
   a frame or format, once used, is never edited; a change gets a new version. */

/**
 * Edit's frame, version 1 (`image_to_image`, with the version being edited as [1]).
 * Plan 08's lesson: describe the clean image we want; never say "keep", "label" or "text",
 * which the model has drawn.
 */
const EDIT_FRAME_V1 = (change: string) =>
  [
    "Edit of the advertising photograph in [1].",
    `Change: ${change}.`,
    "Change only what is asked; the product, its shape, colours and markings, the scene, lighting, camera and framing stay exactly as they are in [1].",
    "The image is clean: no writing, lettering, captions, logos, badges or watermarks are added anywhere.",
  ].join("\n");

/** The full prompt for one Edit. Saved on the job, sent unchanged. */
export function editPrompt(userWords: string): string {
  const change = cleanBrief(userWords);
  if (!change) throw new Error("the edit is empty");
  const prompt = EDIT_FRAME_V1(change);
  if (prompt.length > SENT_PROMPT_MAX) throw new Error(`prompt is over ${SENT_PROMPT_MAX} characters`);
  return prompt;
}

/** Longest prompt we put in an effect URL. */
export const EFFECT_WORDS_MAX = 200;

/**
 * The user's words, made safe inside a transformation: letters, digits, spaces, `'`, `.`
 * and `-` only. `,` `;` `:` `/` `_` `(` `)` `%` and the rest are separators in Cloudinary's
 * URL syntax, so they become spaces. Cut at a word boundary within 200 characters.
 * Empty means "no prompt" (Background) or "refuse" (Remove).
 */
export function effectWords(userWords: string): string {
  const words = cleanBrief(userWords)
    .replace(/[^\p{L}\p{N} '.-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.'-]+|[.'-]+$/g, "");
  if (words.length <= EFFECT_WORDS_MAX) return words;
  const cut = words.slice(0, EFFECT_WORDS_MAX + 1);
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : words.slice(0, EFFECT_WORDS_MAX)).trim();
}

/**
 * Background's seed, from the browser's key for that press: the same press (a retry, a
 * double click) gives the same URL, so Cloudinary serves what it already made; a new
 * press gives a new background. 1 to 999 999.
 */
export function seedFor(idempotencyKey: string): number {
  const hex = idempotencyKey.replace(/[^0-9a-f]/gi, "").slice(-12);
  if (hex.length < 6) throw new Error("the key has too few hex digits");
  return (Number.parseInt(hex, 16) % 999_999) + 1;
}

/** Background, version 1: `gen_background_replace`, with a prompt only if the user wrote one. */
export function backgroundEffect(userWords: string, seed: number): string {
  if (!Number.isInteger(seed) || seed < 1) throw new Error("seed must be a positive integer");
  const words = effectWords(userWords);
  return words ? `gen_background_replace:prompt_${words};seed_${seed}` : `gen_background_replace:seed_${seed}`;
}

/** Remove, version 1: `gen_remove` of what the user named, and its shadow. */
export function removeEffect(userWords: string): string {
  const words = effectWords(userWords);
  if (!words) throw new Error("say what to remove");
  return `gen_remove:prompt_${words};remove-shadow_true`;
}

/* 16:9 fill (plan 10): the request for a version's wide format. Same rule: never edit a
   version once used; a change is `fill-v2`, and saved rows keep naming what they sent. */

/**
 * Every fill request ever used, by key. Version 1: pad the version to 1920×1080 and let
 * `b_gen_fill` paint the sides (the version is scaled to 1080 px high and centred). No
 * prompt, so the scene simply continues. A transformation, not an effect, so it is saved
 * whole and put in the signed URL as it is.
 */
export const FILLS = {
  "fill-v1": "b_gen_fill,c_pad,g_center,w_1920,h_1080",
} as const;

export const FILL_KEY = "fill-v1" satisfies keyof typeof FILLS;

/** The request saved on a fill job (`Generation.prompt`) and sent unchanged by the runner. */
export function fillRequest(): string {
  return FILLS[FILL_KEY];
}

/** Is this saved text one of our fill requests? (The runner sends nothing else as a fill.) */
export function isFillRequest(saved: string): boolean {
  return (Object.values(FILLS) as string[]).includes(saved);
}
