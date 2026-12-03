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
 * One rule: a key fixes the template; its inputs are the brief and, from plan 14, the
 * product insight. So never edit a direction or a frame in place. Add a new frame or a
 * new direction with the next version, point `ORDER` at it, and leave the old entries
 * alone: saved rows name them, and the headline plan reads `headlineSpace(key)` for them.
 * Both inputs end up inside the saved prompt, so one row still explains every image.
 */

/* Product insight (plan 14): what Cloudinary AI Vision saw in the photo. `lib/cloudinary/vision.ts`
   validates the answer's shape; `cleanInsight` below decides which words may reach a prompt. */

export const INSIGHT_CATEGORIES = [
  "beauty",
  "fashion",
  "footwear",
  "food-drink",
  "electronics",
  "home",
  "jewellery",
  "sport",
  "toys",
  "other",
] as const;

export type InsightCategory = (typeof INSIGHT_CATEGORIES)[number];

/** The insight as the vision model answered, before cleaning. */
export type RawInsight = {
  product: string;
  category: string;
  colours: string[];
  materials: string[];
  lifestyleSetting: string;
  backdropColour: string;
  ideas: string[];
};

/** The insight after `cleanInsight`: only short, plain words that are safe in a prompt. */
export type ProductInsight = {
  product: string;
  category: InsightCategory;
  colours: string[];
  materials: string[];
  lifestyleSetting: string;
  backdropColour: string;
  ideas: string[];
};

/**
 * Words we never let into a prompt from the insight. Plan 08: the image model *draws*
 * words like these ("keep the label" gave a sneaker a tag reading "Keep"; "studio" drew a
 * light on a stand). A field containing one is dropped, not edited.
 */
const FORBIDDEN_INSIGHT = /\b(text|texts|label|labels|labelled|logo|logos|word|words|letter|letters|lettering|sign|signs|signage|brand|brands|branded|branding|caption|captions|writing|written|print|printed|typography|font|keep|studio|watermark)\b/i;

/** One field, tidied: letters, digits, spaces and ' , . - only, cut at a word boundary. "" if unusable. */
export function insightWords(value: string, max: number): string {
  const words = value
    .replace(/\[(\d+)\]/g, " ")
    .replace(/[^\p{L}\p{N} ',.-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[,.'-]+|[,.'-]+$/g, "")
    .trim();
  if (!words || FORBIDDEN_INSIGHT.test(words)) return "";
  if (words.length <= max) return words;
  const cut = words.slice(0, max + 1);
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : words.slice(0, max)).replace(/[,.'-]+$/, "").trim();
}

/** Limits per field. The longest insight still fits a 500-character brief under `SENT_PROMPT_MAX`. */
export const INSIGHT_LIMITS = {
  product: 80,
  item: 24,
  items: 4,
  lifestyleSetting: 120,
  backdropColour: 40,
  idea: 32,
  ideas: 3,
} as const;

function cleanList(values: string[], max: number, count: number): string[] {
  const out: string[] = [];
  for (const value of values) {
    const words = insightWords(value, max);
    if (words && !out.some((seen) => seen.toLowerCase() === words.toLowerCase())) out.push(words);
    if (out.length === count) break;
  }
  return out;
}

/**
 * Decide what of the vision answer may reach a prompt. Null when the product itself
 * can't be named safely: then Generate uses the plain `-v2` directions.
 */
export function cleanInsight(raw: RawInsight): ProductInsight | null {
  const product = sentenceCase(insightWords(raw.product, INSIGHT_LIMITS.product));
  if (!product) return null;
  const category = (INSIGHT_CATEGORIES as readonly string[]).includes(raw.category) ? (raw.category as InsightCategory) : "other";
  return {
    product,
    category,
    colours: cleanList(raw.colours, INSIGHT_LIMITS.item, INSIGHT_LIMITS.items),
    materials: cleanList(raw.materials, INSIGHT_LIMITS.item, INSIGHT_LIMITS.items),
    lifestyleSetting: sentenceCase(insightWords(raw.lifestyleSetting, INSIGHT_LIMITS.lifestyleSetting)),
    backdropColour: insightWords(raw.backdropColour, INSIGHT_LIMITS.backdropColour),
    ideas: cleanList(raw.ideas, INSIGHT_LIMITS.idea, INSIGHT_LIMITS.ideas),
  };
}

/**
 * "Pink glass bottle" → "pink glass bottle": these words sit mid-sentence in a prompt
 * (plan 14's real check read "the Pink glass perfume bottle"). An acronym ("LED lamp") stays.
 */
function sentenceCase(words: string): string {
  return /^\p{Lu}(?!\p{Lu})/u.test(words) ? words[0].toLowerCase() + words.slice(1) : words;
}

/** "amber", "amber and gold", "amber, gold and black". */
function listWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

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

type FrameParts = { brief: string; direction: Direction; space: string; insight?: ProductInsight };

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
  // Frame 3 (plan 14): frame 2, naming the product and its colours and materials from the insight.
  3: ({ brief, direction, space, insight }: FrameParts) => {
    if (!insight) throw new Error("frame 3 needs a product insight");
    const colours = insight.colours.length ? ` (${listWords(insight.colours)})` : "";
    const materials = insight.materials.length ? ` (${listWords(insight.materials)})` : "";
    return [
      `Advertising photograph of the product in [1]: ${insight.product}.`,
      `Brief: ${brief}.`,
      `Product: the ${insight.product} must look identical to [1]: same shape, proportions, colours${colours}, materials${materials} and markings, nothing added to it.`,
      `Scene: ${direction.scene}; where the brief names a setting, mood, season or props, follow the brief instead.`,
      `Lighting: ${direction.lighting}.`,
      `Camera: ${direction.camera}.`,
      `Composition: the whole product in frame with room on every side, ${direction.placement}; ${space} is calm and empty, kept free for a headline.`,
      "Finish: photorealistic premium commercial product photography, true-to-life colour, crisp focus on the product.",
      "The image is clean: no writing, lettering, captions, logos, badges or watermarks are added anywhere, on the product or around it.",
    ];
  },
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

  // v3 (plan 14): frame 3, with the insight filled into {placeholders} (see `fillInsight`).
  "studio-v3": {
    key: "studio-v3",
    frame: 3,
    ...STUDIO,
    scene: "a seamless plain paper backdrop in a soft colour that complements its {colours}, curving into a smooth matching surface; no lights, stands or equipment in view",
  },
  "lifestyle-v3": { key: "lifestyle-v3", frame: 3, ...LIFESTYLE, scene: "{lifestyleSetting}, with a few relevant props" },
  "bold-colour-v3": {
    key: "bold-colour-v3",
    frame: 3,
    ...BOLD_COLOUR,
    scene: "a bold, saturated {backdropColour} backdrop and surface that contrasts with the product",
  },
  "low-key-v3": {
    key: "low-key-v3",
    frame: 3,
    ...LOW_KEY,
    lighting: "low-key light with a rim light tracing the edges of its {materials}",
  },
};

/**
 * Which direction each variation gets: variation n → ORDER[n - 1]. The first two are the
 * most different from each other, because Free makes 2 variations.
 */
const ORDER = ["studio-v2", "lifestyle-v2", "bold-colour-v2", "low-key-v2"] as const;
/** The same order when the photo has an insight (plan 14). */
const ORDER_WITH_INSIGHT = ["studio-v3", "lifestyle-v3", "bold-colour-v3", "low-key-v3"] as const;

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

/**
 * The direction for variation `n`, counting from 1: `-v3` when the photo has an insight,
 * `-v2` otherwise. Deterministic: a retry gets the same one.
 */
export function directionFor(variation: number, withInsight = false): Direction {
  if (!Number.isInteger(variation) || variation < 1 || variation > MAX_VARIATIONS) {
    throw new Error(`variation must be 1 to ${MAX_VARIATIONS}`);
  }
  return DIRECTIONS[(withInsight ? ORDER_WITH_INSIGHT : ORDER)[variation - 1]];
}

/** What each placeholder becomes when the insight has nothing for it. */
const INSIGHT_FALLBACKS = {
  colours: "colours",
  materials: "materials",
  lifestyleSetting: LIFESTYLE.scene,
  backdropColour: "solid colour",
} as const;

/** A `-v3` direction with the insight's words in its {placeholders}. */
function fillInsight(direction: Direction, insight: ProductInsight): Direction {
  const values: Record<keyof typeof INSIGHT_FALLBACKS, string> = {
    colours: listWords(insight.colours) || INSIGHT_FALLBACKS.colours,
    materials: listWords(insight.materials) || INSIGHT_FALLBACKS.materials,
    lifestyleSetting: insight.lifestyleSetting || INSIGHT_FALLBACKS.lifestyleSetting,
    backdropColour: insight.backdropColour || INSIGHT_FALLBACKS.backdropColour,
  };
  const fill = (text: string) =>
    text.replace(/\{(colours|materials|lifestyleSetting|backdropColour)\}/g, (_, name: keyof typeof values) => values[name]);
  return { ...direction, scene: fill(direction.scene), lighting: fill(direction.lighting) };
}

/** Where a saved ad kept its headline space, or null for a key we don't know (or none). */
export function headlineSpace(key: string | null): HeadlineSpace | null {
  if (isCreativeKey(key)) return "top";
  return key && Object.hasOwn(DIRECTIONS, key) ? DIRECTIONS[key].headlineSpace : null;
}

/* Creative ads (Generate, from plan 16): no fixed looks. The image model is briefed as an art
   director that invents one concept per ad and designs the whole ad, type included. We fix
   only what must never vary: the exact product, legible correctly spelled type, no invented
   claims. Same rule as above: once used, a brief's text and its angles are never edited; a
   change is a new version (creative-v1 in plan 16, creative-v2 in plan 17, creative-v3 in plan 18). */

/** The key of plan 16's first creative brief. Saved jobs keep it; new jobs use `CREATIVE_KEY`. */
export const CREATIVE_V1_KEY = "creative-v1";

/** The key of plan 17's creative brief. Saved jobs keep it. */
export const CREATIVE_V2_KEY = "creative-v2";

/** The key saved on every new Generate job: the current creative brief (plan 18). */
export const CREATIVE_KEY = "creative-v3";

/** Is this a creative brief's key (any version)? */
export function isCreativeKey(key: string | null): boolean {
  return key === CREATIVE_V1_KEY || key === CREATIVE_V2_KEY || key === CREATIVE_KEY;
}

/** creative-v1's starting points (plan 16). Saved creative-v1 prompts quote them; never edit. */
export const CREATIVE_ANGLES_V1 = [
  "a surprising visual metaphor for what the product does or how it makes people feel",
  "a bold editorial still life, art-directed like a fashion magazine spread",
  "a cinematic scene that tells a small story with the product at its heart",
  "a playful change of scale, with the product giant or tiny in its world",
  "a dynamic moment frozen in time that shows the product's benefit in action",
  "a graphic, colour-blocked composition with strong shapes and a striking palette",
  "a luxurious sculptural set with dramatic light and rich materials",
  "a surreal, dreamlike setting that still looks photographic",
  "the product in a vivid real place where the people who love it spend their time",
  "a minimal, confident layout built on one bold idea and generous negative space",
  "a world built from the product's ingredients, materials, origin or sound",
  "high-energy pop culture attitude: saturated colour, motion and confidence",
] as const;

/**
 * The creative territories (plan 17; creative-v2 and creative-v3): ways into an idea, not looks. Each ad in a
 * round starts from a different one, and the model invents the concept itself; the brief
 * always leads. Named and concrete, so the model reaches for a real advertising technique.
 * Append only (saved prompts quote them); order matters for `creativeAngles`.
 */
export const CREATIVE_ANGLES = [
  "visual metaphor: the benefit shown as one unexpected image, the way the best print ads say it without explaining",
  "editorial still life: a sculptural, fashion-magazine arrangement with bold styling and a confident palette",
  "cinematic story: a single frame from a film in which the product is the turning point",
  "scale play: the product monumental in a real landscape or city, or tiny in a giant world",
  "the decisive moment: a high-speed frozen instant (a splash, burst, leap or gust) that shows what the product does",
  "graphic pop: flat fields of bold colour, strong geometric shapes and hard light, like a modernist poster",
  "luxury set: rich materials such as stone, silk, velvet, glass or brushed metal, under dramatic sculpted light",
  "photographic surrealism: an impossible but believable scene, like a dream shot on film",
  "real life, elevated: the product in a vivid real place where the people who love it spend their time, lit like a campaign",
  "bold minimalism: one striking colour, one idea and vast negative space",
  "origin world: a world built from the product's ingredients, materials, origin or the sensation it gives",
  "culture and attitude: street-campaign energy with saturated colour, motion and swagger",
  "nature as the stage: an extraordinary natural setting (water, ice, desert, flowers or sky) that echoes the product's character",
  "type-led idea: a big, bold headline that plays with the product, sitting behind it, around it or shaped by it",
  "striking contrast: a juxtaposition or split image that makes the product's appeal obvious at a glance",
] as const;

/**
 * The angles for one press of Generate: `count` different ones, shuffled by the press key.
 * The same press (a retry) gets the same angles; a new press gets a new mix. `used` (plan 17):
 * territories this chat's earlier rounds already had go last, so "generate more" brings new
 * ideas until every territory has had a turn.
 */
export function creativeAngles(idempotencyKey: string, count: number, used: readonly string[] = []): string[] {
  if (!Number.isInteger(count) || count < 1 || count > CREATIVE_ANGLES.length) {
    throw new Error(`count must be 1 to ${CREATIVE_ANGLES.length}`);
  }
  const hex = idempotencyKey.replace(/[^0-9a-f]/gi, "");
  if (hex.length < 8) throw new Error("the key has too few hex digits");
  const next = seeded(hex.slice(-8));
  const pool: string[] = [...CREATIVE_ANGLES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const fresh = pool.filter((angle) => !used.includes(angle));
  const again = pool.filter((angle) => used.includes(angle));
  return [...fresh, ...again].slice(0, count);
}

/** The current territories these saved prompts already used (to pass to `creativeAngles`). */
export function usedAngles(prompts: readonly (string | null)[]): string[] {
  return CREATIVE_ANGLES.filter((angle) => prompts.some((prompt) => prompt?.includes(angle)));
}

/**
 * Copy voices (plan 18): each ad in a round gets a different one, so two ads from one press
 * read differently, not just look different. Append only; order matters for `copyTones`.
 */
export const COPY_TONES = [
  "witty: a clever play on words or a double meaning",
  "warm: an emotional promise about how it feels to own or use it",
  "bold and minimal: two or three confident words",
  "sensory: words you can almost feel, taste, hear or smell",
  "provocative: a surprising statement or question that makes people look twice",
  "aspirational: the life or the person the product belongs to",
] as const;

/** A small deterministic generator (mulberry32) seeded from 8 hex digits. */
function seeded(hex8: string): () => number {
  let state = Number.parseInt(hex8, 16) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The copy voices for one press: `count` different ones, shuffled by the key's first digits. */
export function copyTones(idempotencyKey: string, count: number): string[] {
  if (!Number.isInteger(count) || count < 1 || count > COPY_TONES.length) throw new Error(`count must be 1 to ${COPY_TONES.length}`);
  const hex = idempotencyKey.replace(/[^0-9a-f]/gi, "");
  if (hex.length < 8) throw new Error("the key has too few hex digits");
  const next = seeded(hex.slice(0, 8));
  const pool: string[] = [...COPY_TONES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

/** Where an ad runs, read from the brief (plan 18). `any` when it names none, or several kinds. */
export type Channel = "social" | "print" | "outdoor" | "any";

/**
 * Platform names, with a format word right after them ("instagram stories"). They say where
 * the ad runs, never what it shows, so they leave the brief: in the brief they would also
 * allow the platform's name and logo as copy (the fence allows what the brief says).
 */
const PLATFORM = /\b(?:instagram|insta|ig|facebook|fb|tiktok|tik tok|pinterest|linkedin|snapchat|youtube|social media|socials)\b(?:\s+(?:stories|story|posts?|feeds?|reels?|carousels?|shorts|pins?))?/gi;
const PRINT = /\b(?:posters?|print|printed|magazines?|flyers?|brochures?|newspapers?)\b/i;
const OUTDOOR = /\b(?:billboards?|outdoor|out of home|bus (?:stops?|shelters?)|subway|metro)\b/i;
/** Exact words the user put in double quotes (straight or curly): used letter for letter. */
const QUOTED = /["\u201c\u201d\u201e]([^"\u201c\u201d\u201e]{1,80})["\u201c\u201d\u201e]/g;

export type ReadBrief = { brief: string; channel: Channel; quoted: string[] };

/**
 * The user's words, read for the creative brief: tidied (`cleanBrief`), platform names taken
 * out (with the "for", "on" or "and" left dangling), where the ad runs, and any quoted words.
 * The brief can come back empty ("instagram"): the prompt then finds the idea in the product.
 */
export function readBrief(userWords: string): ReadBrief {
  const tidy = cleanBrief(userWords);
  const quoted = [...tidy.matchAll(QUOTED)].map((m) => m[1].trim()).filter(Boolean).slice(0, 2);
  const social = PLATFORM.test(tidy);
  PLATFORM.lastIndex = 0;
  const kinds = [social && "social", PRINT.test(tidy) && "print", OUTDOOR.test(tidy) && "outdoor"].filter(Boolean) as Channel[];
  const MARK = "\u0000";
  const brief = tidy
    .replace(PLATFORM, MARK)
    .replace(new RegExp(`${MARK}(?:\\s*(?:,|/|&|\\+|\\band\\b|\\bor\\b)\\s*${MARK})+`, "g"), MARK)
    .replace(new RegExp(`\\b(?:for|on|in|across|via|to)\\s+${MARK}`, "gi"), MARK)
    .replace(new RegExp(`\\b(?:a|an|the|my|our|your)\\s+${MARK}`, "gi"), MARK)
    .replace(new RegExp(MARK, "g"), "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])(?:\s*[,;:])+/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:&/-]+|[\s,;:&/-]+$/g, "")
    .replace(/^(?:and|or)\s+|\s+(?:and|or|for|on|in|to)$/gi, "")
    .trim();
  return { brief: cleanBrief(brief), channel: kinds.length === 1 ? kinds[0] : "any", quoted };
}

/** What each channel asks of the ad (creative-v3). */
const CHANNEL_LINES: Record<Channel, string> = {
  social:
    "Where it runs: social media feeds, seen on a phone between other posts. Make it scroll-stopping: one bold focal point, strong contrast and colour, very few words in large type that reads at a glance on a small screen.",
  print: "Where it runs: print (a magazine page or poster), seen up close: rich detail, refined typography and a calm, confident layout.",
  outdoor:
    "Where it runs: outdoors (billboards and street posters), seen from far away for a few seconds: the simplest possible idea, a very large product and three words at most.",
  any: "Where it runs: anywhere from a phone feed to a printed page: bold enough to stop a scroll, refined enough for print.",
};

/** The insight's category, as words for "it is …" (`other` says nothing). */
const CATEGORY_WORDS: Partial<Record<InsightCategory, string>> = {
  beauty: "a beauty product",
  fashion: "a fashion piece",
  footwear: "footwear",
  "food-drink": "food or drink",
  electronics: "an electronics product",
  home: "a home product",
  jewellery: "jewellery",
  sport: "sports gear",
  toys: "a toy",
};

type CreativeParts = {
  brief: string;
  angle: string;
  product: string;
  colours: string;
  materials: string;
  /** From creative-v3: */
  tone?: string;
  channel?: Channel;
  quoted?: string[];
  category?: string;
};

/**
 * The creative briefs, by version. Never edited once used; `CREATIVE_FRAME` picks the current one.
 *
 * Version 1 (plan 16): an art director, a starting point, real advertising, the exact product,
 * designed type.
 *
 * Version 2 (plan 17): the same rules, written as a creative process. The model first finds the
 * one product truth for this brief, then one simple, unexpected idea for it, then executes it
 * with named craft: palette, light, set, composition, finish. Copy is asked for as an idea (a
 * twist or a promise, never a caption of the picture) and set like a designer would. It names
 * the clichés that make AI ads look generic (empty backgrounds, floating particles, bokeh,
 * stock staging) and asks for a full-bleed page, so no mock-up frames or borders.
 */
const CREATIVE_FRAMES = {
  1: ({ brief, angle, product, colours, materials }: CreativeParts) => [
    `Create a finished, original print advertisement for ${product}.`,
    `Client brief: ${brief}.`,
    "Act as the art director of a top creative agency: invent one strong, specific concept for this product and this brief, then execute it as a polished, award-worthy ad.",
    `Starting point for this ad's idea: ${angle}. The brief comes first; use the starting point only to shape how the idea is expressed.`,
    "It must look like real high-end advertising, never a plain product photo on an empty background: a designed scene with depth, purposeful props or elements, a considered colour palette, expressive lighting and a strong composition, with the product as the clear hero.",
    `Product: use the exact product from [1], with the same shape, proportions${colours}${materials}, details and markings; do not redesign, recolour, add to or distort it. Show it whole, sharp and beautifully lit, at a size that dominates the ad.`,
    "Typography: design a short, compelling headline of two to five words, and if it helps one short supporting line, into the layout the way a professional ad would, in clean, legible type that is spelled perfectly. Write the words for this product and brief only; no prices, numbers, specifications, certifications, brand names or logos unless they are in the brief or already on the product in [1].",
    "Finish: photorealistic, premium, richly detailed, magazine-quality, in portrait format.",
  ],
  2: ({ brief, angle, product, colours, materials }: CreativeParts) => [
    `Create a finished, original print advertisement for ${product}: one portrait magazine page, crafted to the standard of award-winning campaigns from the world's best creative agencies.`,
    `Client brief: ${brief}.`,
    "Think like the creative director before anything is drawn: find the single most compelling truth about this product for this brief (what it does, how it makes people feel, who it is for), then turn it into one simple, unexpected visual idea that a reader gets in two seconds and remembers. One idea, executed boldly and with wit; never generic.",
    `Creative territory for this ad: ${angle}. The brief leads; use the territory to make the idea distinctive.`,
    "Art direction: a fully designed image, never a plain product shot, catalogue photo or product on an empty background. A deliberate colour palette that complements the product's own colours; lighting with intent and mood; purposeful props, textures and set design that carry the idea; real depth; and a confident composition with one clear focal point and clean space for the type. Every element earns its place: no clutter, no random floating particles, no generic bokeh, no stock-photo staging.",
    `Product: the hero is the exact product from [1], with the same shape, proportions${colours}${materials}, details and markings. Do not redesign, recolour, relabel, add to or distort it. Show it whole, sharp and beautifully lit, large and unmistakable, with physically accurate shadows, reflections and contact with its surroundings; show it more than once only if the idea truly needs it.`,
    "Copy and typography: write one short, clever headline of two to five words that lands the idea (a twist, a promise or a play on words, never a caption of the picture), and at most one short supporting line. Set it like a senior designer: a typeface that suits the product's personality, strong contrast in size and weight, clear hierarchy, generous spacing, integrated with the image rather than pasted on, never covering the product, perfectly spelled and fully legible.",
    "Write only copy for this product and brief: no prices, numbers, specifications, claims, certifications, brand names, logos, web addresses or calls to action unless they are in the brief or already on the product in [1], and no other text anywhere.",
    "Finish: photorealistic and premium, shot like a high-end campaign photograph with precise focus and a refined colour grade, richly detailed, magazine-quality, full-bleed portrait format, with no borders, mock-up frames or watermarks.",
  ],
  3: ({ brief, angle, product, colours, materials, tone, channel = "any", quoted = [], category }: CreativeParts) => [
    `Create a finished, original advertisement for ${product}.`,
    brief ? `Client brief: ${brief}.` : "Client brief: nothing beyond where it runs, so find the idea in the product itself.",
    CHANNEL_LINES[channel],
    `Think like a top agency's creative director before anything is drawn: find the single most compelling truth about this product for this brief and its audience (what it does, how it makes people feel, who it is for${category ? `; it is ${category}` : ""}), then turn it into one simple, unexpected visual idea that a viewer gets in two seconds and remembers. One idea, executed boldly and with wit; never generic. If the brief is loose or only names a mood or a platform, the idea still comes from the product.`,
    `Creative territory for this ad: ${angle}. The brief leads; use the territory to make the idea distinctive.`,
    "Art direction: a fully designed image, never a plain product shot or a product on an empty background: a deliberate palette that complements the product's colours, lighting with intent, purposeful props and set design that carry the idea, real depth, one clear focal point. Every element earns its place: no clutter, random floating particles, generic bokeh or stock-photo staging.",
    `Product: the hero is the exact product from [1], with the same shape, proportions${colours}${materials}, details and markings. Do not redesign, recolour, relabel, add to or distort it. Show it whole, sharp, beautifully lit, large and unmistakable, with physically accurate shadows, reflections and contact with its surroundings.`,
    quoted.length > 0
      ? `Copy: the headline is exactly "${quoted[0]}", letter for letter${quoted[1] ? `, and the supporting line is exactly "${quoted[1]}"` : ", with at most one short supporting line of your own in the same language"}.`
      : `Copy: one short headline (two to five words, fewer if where it runs needs it) that lands the idea, never a caption of the picture, and at most one short supporting line, in the language of the brief. Its voice: ${tone ?? "confident and clear"}.`,
    "Set the type like a senior designer: a typeface that suits the product's personality, strong contrast in size and weight, clear hierarchy, integrated with the image, never covering the product, perfectly spelled and legible at a glance. No prices, discounts, numbers, specifications, claims, certifications, brand names, logos, web addresses, hashtags or calls to action unless they are in the brief or on the product in [1], and no other text anywhere.",
    "Layout: this image is also cropped to square and to 4:5, so keep the headline, any supporting line and the whole product inside the central square of the portrait frame; let only background reach the top and bottom edges.",
    "Deliver the artwork itself, flat and full-bleed: never a mockup of a phone, screen, app, post, billboard, magazine or poster in a scene, and no platform logos, icons, usernames, likes or buttons.",
    "Finish: photorealistic and premium, like a high-end campaign photograph with precise focus and a refined colour grade, richly detailed, portrait format, no borders or watermarks.",
  ],
} as const;

/** The creative brief new Generate jobs use (`CREATIVE_KEY`). */
const CREATIVE_FRAME = 3 satisfies keyof typeof CREATIVE_FRAMES;

/**
 * The full Generate prompt for one ad (the current creative brief, `CREATIVE_KEY`). `[1]` is
 * the product photo. With a product insight (plan 14) the product is named, which helps the
 * model keep it exact, and its category hints at the audience.
 */
export function creativePrompt(userWords: string, angle: string, tone: string, insight?: ProductInsight | null): string {
  if (!cleanBrief(userWords)) throw new Error("the brief is empty");
  const { brief, channel, quoted } = readBrief(userWords);
  const prompt = CREATIVE_FRAMES[CREATIVE_FRAME]({
    brief,
    angle,
    tone,
    channel,
    quoted,
    category: insight ? CATEGORY_WORDS[insight.category] : undefined,
    product: insight ? `the ${insight.product} shown in [1]` : "the product shown in [1]",
    colours: insight?.colours.length ? `, colours (${listWords(insight.colours)})` : ", colours",
    materials: insight?.materials.length ? `, materials (${listWords(insight.materials)})` : ", materials",
  }).join("\n");
  if (prompt.length > SENT_PROMPT_MAX) throw new Error(`prompt is over ${SENT_PROMPT_MAX} characters`);
  return prompt;
}

/**
 * The prompts for one press of Generate: one per ad, each with its own territory (unused ones
 * first, plan 17) and its own copy voice (plan 18). The same press always gets the same prompts.
 */
export function creativePrompts(
  userWords: string,
  idempotencyKey: string,
  count: number,
  insight?: ProductInsight | null,
  used: readonly string[] = [],
): string[] {
  const angles = creativeAngles(idempotencyKey, count, used);
  const tones = copyTones(idempotencyKey, count);
  return angles.map((angle, i) => creativePrompt(userWords, angle, tones[i], insight));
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
export function adPrompt(userWords: string, direction: Direction, insight?: ProductInsight | null): string {
  const brief = cleanBrief(userWords);
  if (!brief) throw new Error("the brief is empty");
  const space = SPACE_WORDS[direction.headlineSpace];
  const usesInsight = direction.frame === 3;
  if (usesInsight && !insight) throw new Error(`${direction.key} needs a product insight`);
  const filled = usesInsight && insight ? fillInsight(direction, insight) : direction;
  const prompt = FRAMES[direction.frame]({ brief, direction: filled, space, insight: insight ?? undefined }).join("\n");
  if (prompt.length > SENT_PROMPT_MAX) throw new Error(`prompt is over ${SENT_PROMPT_MAX} characters`);
  return prompt;
}

/* Edits (plan 09): the requests for Edit, Background and Remove. Same rule as above:
   a frame or format, once used, is never edited; a change gets a new version. */

/**
 * Edit's frames (`image_to_image`). Never edited once used; `EDIT_FRAME` picks the current one.
 *
 * Version 1 (plan 09), the version being edited as [1]. Plan 08's lesson for the economy
 * model: describe the clean image; never say "keep", "label" or "text".
 *
 * Version 2 (plan 16), for gpt-image-2.5: the version being edited as [1] and the original
 * product photo as [2], so a chain of edits can't drift the product away from the real one.
 * Version 1 forbade all text, which contradicted requests like "add a headline" and made the
 * model write gibberish; version 2 designs requested words properly and adds none otherwise.
 */
const EDIT_FRAMES = {
  1: (change: string) =>
    [
      "Edit of the advertising photograph in [1].",
      `Change: ${change}.`,
      "Change only what is asked; the product, its shape, colours and markings, the scene, lighting, camera and framing stay exactly as they are in [1].",
      "The image is clean: no writing, lettering, captions, logos, badges or watermarks are added anywhere.",
    ],
  2: (change: string) =>
    [
      "Edit the advertisement in [1].",
      `Requested change: ${change}.`,
      "Make that change fully and with the same art direction and quality as a top agency would; keep everything the request doesn't touch as it is in [1].",
      "Product: it must stay exactly the product shown in [2], the original product photo, with the same shape, proportions, colours, materials, details and markings; use [2] to keep it accurate, never redesign or distort it.",
      "Typography: if the request asks for words, a headline or a poster, design the type into the layout professionally, in clean legible type spelled perfectly, using the exact words given or short fitting copy; never add prices, numbers, specifications or brand names that weren't asked for. If it doesn't ask for words, add no new text.",
      "Finish: photorealistic, premium, richly detailed, same portrait format as [1].",
    ],
} as const;

/** The edit frame new Edit jobs use. Its prompt needs the original product photo as [2]. */
export const EDIT_FRAME = 2 satisfies keyof typeof EDIT_FRAMES;

/** Does this saved Edit prompt refer to the original product photo as [2]? */
export function editUsesOriginal(prompt: string): boolean {
  return prompt.includes("[2]");
}

/** The full prompt for one Edit. Saved on the job, sent unchanged. */
export function editPrompt(userWords: string): string {
  const change = cleanBrief(userWords);
  if (!change) throw new Error("the edit is empty");
  const prompt = EDIT_FRAMES[EDIT_FRAME](change).join("\n");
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
