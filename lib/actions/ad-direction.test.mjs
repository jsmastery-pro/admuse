// node --test lib/actions/ad-direction.test.mjs — Node 24 runs the TypeScript file directly.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DIRECTIONS,
  FILLS,
  fillRequest,
  isFillRequest,
  DIRECTION_KEY,
  MAX_VARIATIONS,
  SENT_PROMPT_MAX,
  adPrompt,
  cleanBrief,
  directionFor,
  headlineSpace,
} from "./ad-direction.ts";

const FRAME_LINES = [
  "Advertising photograph of the product in [1].",
  "Product: the product must look identical to [1]",
  "Scene: ",
  "Lighting: ",
  "Camera: ",
  "Composition: ",
  "kept free for a headline",
  "Finish: photorealistic",
  "The image is clean: no writing, lettering, captions, logos, badges or watermarks are added anywhere",
];

test("a three-word brief gets every part of the frame", () => {
  const prompt = adPrompt("summer perfume ad", directionFor(1));
  assert.ok(prompt.includes("Brief: summer perfume ad."), prompt);
  for (const line of FRAME_LINES) assert.ok(prompt.includes(line), line);
});

test("the brief comes before the direction, and wins over its scene", () => {
  const prompt = adPrompt("on a beach at sunset", directionFor(1));
  assert.ok(prompt.indexOf("Brief:") < prompt.indexOf("Scene:"));
  assert.ok(prompt.includes("where the brief names a setting, mood, season or props, follow the brief instead"));
});

test("each variation gets its own direction, key and prompt", () => {
  const directions = Array.from({ length: MAX_VARIATIONS }, (_, i) => directionFor(i + 1));
  const keys = directions.map((d) => d.key);
  assert.deepEqual(keys, ["studio-v2", "lifestyle-v2", "bold-colour-v2", "low-key-v2"]);
  assert.deepEqual(directions.map((d) => d.headlineSpace), ["top", "left", "top", "left"]);
  const prompts = new Set(directions.map((d) => adPrompt("summer perfume ad", d)));
  assert.equal(prompts.size, MAX_VARIATIONS);
});

test("the headline space is named in the composition", () => {
  assert.ok(adPrompt("x", directionFor(1)).includes("the top third of the frame is calm and empty"));
  assert.ok(adPrompt("x", directionFor(2)).includes("the left 40 % of the frame is calm and empty"));
});

test("the same input always makes the same prompt", () => {
  assert.equal(adPrompt("Red sneaker, city night", directionFor(2)), adPrompt("Red sneaker, city night", directionFor(2)));
});

test("the brief is tidied, and can't point at a reference image", () => {
  assert.equal(cleanBrief("  summer \n\n perfume\tad ... "), "summer perfume ad");
  assert.equal(cleanBrief("replace [1] with [2]"), "replace 1 with 2");
  assert.ok(!adPrompt("use [2] as the background", directionFor(1)).includes("[2]"));
});

test("a 500-character brief stays under the cap", () => {
  for (let n = 1; n <= MAX_VARIATIONS; n++) {
    const prompt = adPrompt("a".repeat(500), directionFor(n));
    assert.ok(prompt.length <= SENT_PROMPT_MAX, `${prompt.length}`);
  }
});

test("an empty brief and an out-of-range variation are refused", () => {
  assert.throws(() => adPrompt(" . ", directionFor(1)));
  for (const bad of [0, 5, 1.5, -1]) assert.throws(() => directionFor(bad), String(bad));
});

test("every key is well formed and matches its entry", () => {
  for (const [key, direction] of Object.entries(DIRECTIONS)) {
    assert.match(key, DIRECTION_KEY);
    assert.equal(direction.key, key);
  }
  assert.doesNotMatch("Bad Key", DIRECTION_KEY);
});

test("headlineSpace reads a saved key", () => {
  assert.equal(headlineSpace("studio-v1"), "top");
  assert.equal(headlineSpace("studio-v2"), "top");
  assert.equal(headlineSpace("low-key-v1"), "left");
  assert.equal(headlineSpace("lifestyle-v2"), "left");
  assert.equal(headlineSpace(null), null);
  assert.equal(headlineSpace("nope-v1"), null);
  assert.equal(headlineSpace("constructor"), null);
});

test("the frame never uses the words the model drew as text in plan 08's first check", () => {
  for (let n = 1; n <= MAX_VARIATIONS; n++) {
    const frame = adPrompt("x", directionFor(n)).replace("Brief: x.", "").toLowerCase();
    for (const word of ["keep", "label", "printed text", "re-letter", "studio"]) {
      assert.ok(!frame.includes(word), `${directionFor(n).key} says "${word}"`);
    }
  }
});

test("an old key still makes exactly the text saved with it (studio-v1, plan 08's first real run)", () => {
  const saved = [
    "Advertising photograph of the product in [1].",
    "Brief: summer perfume ad.",
    "Product: keep the product exactly as it appears in [1], with the same shape, proportions, colours, materials, label and printed text; do not redraw, restyle or re-letter it.",
    "Scene: a seamless studio backdrop in a soft colour that complements the product, on a smooth matching surface; where the brief names a setting, mood, season or props, follow the brief instead.",
    "Lighting: a large soft key light from the upper left with gentle fill and a soft natural shadow under the product.",
    "Camera: at product height, 85 mm lens look, the whole product sharp.",
    "Composition: the whole product in frame with room on every side, centred in the lower half; the top third of the frame is calm and empty, kept free for a headline.",
    "Finish: photorealistic premium commercial product photography, true-to-life colour, crisp focus on the product.",
    "No added text, letters, numbers, logos, watermarks, signs or price tags anywhere; only the product's own label.",
  ].join("\n");
  assert.equal(adPrompt("summer perfume ad", DIRECTIONS["studio-v1"]), saved);
});

test("versions of one direction share its headline space", () => {
  for (const [key, direction] of Object.entries(DIRECTIONS)) {
    const v1 = DIRECTIONS[key.replace(/-v\d+$/, "-v1")];
    assert.equal(direction.headlineSpace, v1.headlineSpace, key);
  }
});

/* Edits (plan 09) */

import { EFFECT_WORDS_MAX, backgroundEffect, editPrompt, editUsesOriginal, effectWords, removeEffect, seedFor } from "./ad-direction.ts";

test("an edit prompt (frame 2) carries the change, the original photo as [2] and the type rule", () => {
  const prompt = editPrompt("  make the bottle matte black. ");
  assert.ok(prompt.startsWith("Edit the advertisement in [1]."), prompt);
  assert.ok(prompt.includes("Requested change: make the bottle matte black."), prompt);
  assert.ok(prompt.includes("exactly the product shown in [2], the original product photo"), prompt);
  assert.ok(prompt.includes("If it doesn't ask for words, add no new text."), prompt);
  assert.ok(editUsesOriginal(prompt), "the runner sends the original as [2]");
  // A user's own "[2]" can't point at a reference image (cleanBrief strips the brackets).
  assert.ok(!editPrompt("swap with [2]").includes("swap with [2]"));
  assert.throws(() => editPrompt(" ... "));
});

test("an edit asking for a poster isn't told to add no text", () => {
  const prompt = editPrompt("add the headline Summer Sound and make it a poster");
  assert.ok(prompt.includes("Requested change: add the headline Summer Sound and make it a poster."), prompt);
  assert.ok(!prompt.includes("no writing, lettering"), "frame 1's blanket rule is gone");
});

test("effect words never contain Cloudinary's separators", () => {
  const words = effectWords("the cup, the saucer; a_spoon (left) 50% off: now/then? [1] #tag");
  assert.ok(!/[,;:/_()%?#\[\]]/.test(words), words);
  assert.equal(words, "the cup the saucer a spoon left 50 off now then 1 tag");
  assert.equal(effectWords("the café's sign — please"), "the café's sign please");
  assert.equal(effectWords(" ;;; "), "");
  const long = effectWords("word ".repeat(100));
  assert.ok(long.length <= EFFECT_WORDS_MAX && !long.endsWith(" "), long);
});

test("the seed is fixed per press and differs between presses", () => {
  const a = "0193b8a2-7c1e-7d3f-9a4b-1c2d3e4f5a6b";
  const b = "0193b8a2-7c1e-7d3f-9a4b-1c2d3e4f5a6c";
  assert.equal(seedFor(a), seedFor(a));
  assert.notEqual(seedFor(a), seedFor(b));
  assert.ok(seedFor(a) >= 1 && seedFor(a) <= 999_999);
});

test("background has a prompt only when the user wrote one", () => {
  assert.equal(backgroundEffect("a marble counter.", 42), "gen_background_replace:prompt_a marble counter;seed_42");
  assert.equal(backgroundEffect("   ", 42), "gen_background_replace:seed_42");
  assert.throws(() => backgroundEffect("x", 0));
});

test("remove names the object, removes its shadow, and refuses nothing", () => {
  assert.equal(removeEffect("the coffee cup"), "gen_remove:prompt_the coffee cup;remove-shadow_true");
  assert.throws(() => removeEffect(" , ; "));
});

test("fill-v1 pads to 1920×1080 with a generative fill, and is the only fill request", () => {
  assert.equal(fillRequest(), "b_gen_fill,c_pad,g_center,w_1920,h_1080");
  assert.equal(FILLS["fill-v1"], fillRequest());
  assert.ok(isFillRequest(fillRequest()));
  for (const other of ["b_gen_fill,c_pad,w_1920,h_1080/e_gen_remove", "gen_remove:prompt_x", "", "b_gen_fill:prompt_x,c_pad,w_1920,h_1080"]) {
    assert.ok(!isFillRequest(other), other);
  }
});

/* Plan 14: product insight, frame 3 and the -v3 directions. */
import { cleanInsight, insightWords, INSIGHT_LIMITS } from "./ad-direction.ts";

const RAW = {
  product: "amber glass perfume bottle with a gold cap",
  category: "beauty",
  colours: ["amber", "gold", "Amber"],
  materials: ["glass", "metal"],
  lifestyleSetting: "a sunlit marble bathroom vanity with eucalyptus",
  backdropColour: "deep coral",
  ideas: ["Summer beach", "Evening luxury", "Fresh botanical", "A fourth idea"],
};

test("cleanInsight keeps plain words, dedupes, and caps the lists", () => {
  const insight = cleanInsight(RAW);
  assert.equal(insight.product, RAW.product);
  assert.deepEqual(insight.colours, ["amber", "gold"]);
  assert.equal(insight.ideas.length, 3);
  assert.equal(cleanInsight({ ...RAW, category: "spaceships" }).category, "other");
});

test("words the image model would draw never reach a prompt", () => {
  assert.equal(insightWords("bottle with a gold label", 80), "");
  assert.equal(insightWords("Chanel logo cap", 80), "");
  assert.equal(insightWords("a photo studio with softboxes", 120), "");
  assert.equal(cleanInsight({ ...RAW, product: "box with printed text" }), null);
  assert.deepEqual(cleanInsight({ ...RAW, ideas: ["Bold brand story", "Summer beach"] }).ideas, ["Summer beach"]);
});

test("insight words lose separators, image tokens and length", () => {
  assert.equal(insightWords("amber [1] bottle; gold_cap!", 80), "amber bottle gold cap");
  const long = insightWords("word ".repeat(10).replace(/word/g, "glass"), 24);
  assert.ok(long.length <= 24 && !long.endsWith(" "), long);
});

test("-v3 prompts name the product, its colours and materials, and insight scenes", () => {
  const insight = cleanInsight(RAW);
  const prompts = [1, 2, 3, 4].map((n) => adPrompt("summer", directionFor(n, true), insight));
  assert.deepEqual([1, 2, 3, 4].map((n) => directionFor(n, true).key), ["studio-v3", "lifestyle-v3", "bold-colour-v3", "low-key-v3"]);
  for (const prompt of prompts) {
    assert.ok(prompt.startsWith("Advertising photograph of the product in [1]: amber glass perfume bottle with a gold cap."));
    assert.ok(prompt.includes("colours (amber and gold), materials (glass and metal)"), prompt);
    assert.ok(!prompt.includes("{"), prompt);
  }
  assert.ok(prompts[0].includes("complements its amber and gold"));
  assert.ok(prompts[1].includes("Scene: a sunlit marble bathroom vanity with eucalyptus, with a few relevant props"));
  assert.ok(prompts[2].includes("a bold, saturated deep coral backdrop"));
  assert.ok(prompts[3].includes("rim light tracing the edges of its glass and metal"));
});

test("-v3 without an insight throws; empty insight fields fall back", () => {
  assert.throws(() => adPrompt("summer", directionFor(1, true)), /needs a product insight/);
  const sparse = cleanInsight({ ...RAW, colours: [], materials: [], lifestyleSetting: "", backdropColour: "" });
  const prompt = adPrompt("summer", directionFor(2, true), sparse);
  assert.ok(prompt.includes("same shape, proportions, colours, materials and markings"), prompt);
  assert.ok(prompt.includes("a real, tasteful place where this product is naturally used"), prompt);
});

test("a 500-character brief and the longest insight stay under the cap", () => {
  const long = (n) => "x".repeat(n);
  const insight = cleanInsight({
    product: long(INSIGHT_LIMITS.product),
    category: "home",
    colours: Array.from({ length: 4 }, (_, i) => `${i}${long(23)}`),
    materials: Array.from({ length: 4 }, (_, i) => `${i}${long(23)}`),
    lifestyleSetting: long(120),
    backdropColour: long(40),
    ideas: [],
  });
  for (const n of [1, 2, 3, 4]) {
    assert.ok(adPrompt("b".repeat(500), directionFor(n, true), insight).length <= SENT_PROMPT_MAX);
  }
});

test("the product and setting read mid-sentence: first letter lowered, acronyms kept", () => {
  assert.equal(cleanInsight({ ...RAW, product: "Pink glass perfume bottle" }).product, "pink glass perfume bottle");
  assert.equal(cleanInsight({ ...RAW, product: "LED desk lamp" }).product, "LED desk lamp");
  assert.equal(cleanInsight({ ...RAW, lifestyleSetting: "A luxurious white marble vanity" }).lifestyleSetting, "a luxurious white marble vanity");
});

/* The creative brief: no fixed looks; one territory per ad, from the press key (plan 16),
   new territories for later rounds (plan 17), copy voices, where it runs, quoted words and a
   crop-safe layout (creative-v3, plan 18). */
import {
  COPY_TONES,
  CREATIVE_ANGLES,
  CREATIVE_ANGLES_V1,
  CREATIVE_KEY,
  CREATIVE_V1_KEY,
  CREATIVE_V2_KEY,
  copyTones,
  creativeAngles,
  creativePrompt,
  creativePrompts,
  isCreativeKey,
  readBrief,
  usedAngles,
} from "./ad-direction.ts";

const KEY = "0b7d4a5e-9c1f-4e2a-8f3b-6d5c4b3a2f10";
const OTHER_KEYS = ["1a2b3c4d-0000-4000-8000-00000000aaaa", "9f8e7d6c-1111-4111-8111-11111111bbbb", "5e4d3c2b-2222-4222-8222-22222222cccc"];
const TONE = COPY_TONES[0];

test("creative angles and copy voices: distinct, repeatable per press, different across presses", () => {
  const four = creativeAngles(KEY, 4);
  assert.equal(new Set(four).size, 4);
  assert.ok(four.every((angle) => CREATIVE_ANGLES.includes(angle)));
  assert.deepEqual(creativeAngles(KEY, 4), four, "a retry of the same press gets the same angles");
  assert.ok(new Set(OTHER_KEYS.map((key) => creativeAngles(key, 2).join("|"))).size > 1, "new presses get new mixes");
  const tones = copyTones(KEY, 4);
  assert.equal(new Set(tones).size, 4);
  assert.deepEqual(copyTones(KEY, 4), tones);
  assert.ok(new Set(OTHER_KEYS.map((key) => copyTones(key, 2).join("|"))).size > 1);
  assert.throws(() => creativeAngles(KEY, 0));
  assert.throws(() => creativeAngles(KEY, CREATIVE_ANGLES.length + 1));
  assert.throws(() => creativeAngles("zz", 2));
  assert.throws(() => copyTones(KEY, COPY_TONES.length + 1));
  for (const key of [CREATIVE_KEY, CREATIVE_V2_KEY, CREATIVE_V1_KEY]) {
    assert.equal(DIRECTION_KEY.test(key), true, "fits the CHECK on Generation.direction");
    assert.equal(headlineSpace(key), "top");
    assert.equal(isCreativeKey(key), true);
  }
  assert.equal(CREATIVE_KEY, "creative-v3");
  assert.equal(CREATIVE_ANGLES_V1.length, 12, "creative-v1's territories are kept for saved rows");
});

test("a later round gets territories the chat hasn't used yet, until all have had a turn", () => {
  const first = creativeAngles(KEY, 4);
  const earlier = first.map((angle) => creativePrompt("summer", angle, TONE));
  assert.deepEqual(usedAngles([...earlier, null]), CREATIVE_ANGLES.filter((angle) => first.includes(angle)));
  const second = creativeAngles(OTHER_KEYS[1], 4, usedAngles(earlier));
  assert.ok(second.every((angle) => !first.includes(angle)), "no repeats while fresh ones are left");
  const wrap = creativeAngles(KEY, 2, CREATIVE_ANGLES.slice(0, CREATIVE_ANGLES.length - 1));
  assert.equal(wrap[0], CREATIVE_ANGLES.at(-1), "the one fresh territory comes first");
  assert.equal(new Set(wrap).size, 2, "then a used one, never a duplicate");
});

test("readBrief takes platform names out, and says where the ad runs", () => {
  const cases = [
    ["create ads for instagram", "create ads", "social"],
    ["Create highly aesthetic instagram ads", "Create highly aesthetic ads", "social"],
    ["summer vibes for Instagram stories and Facebook", "summer vibes", "social"],
    ["Ads for IG, FB & TikTok", "Ads", "social"],
    ["instagram", "", "social"],
    ["cozy autumn poster", "cozy autumn poster", "print"],
    ["billboard for the city launch", "billboard for the city launch", "outdoor"],
    ["an instagram post and a magazine ad", "a magazine ad", "any"],
    ["tell a love story", "tell a love story", "any"],
  ];
  for (const [words, brief, channel] of cases) {
    const read = readBrief(words);
    assert.equal(read.brief, brief, words);
    assert.equal(read.channel, channel, words);
  }
  assert.deepEqual(readBrief('headline "Sound Beyond", tagline \u201cMade for nights\u201d').quoted, ["Sound Beyond", "Made for nights"]);
});

test("a creative prompt runs a creative process, keeps the product exact and fences the copy", () => {
  const [angle] = creativeAngles(KEY, 1);
  const prompt = creativePrompt("  summer   vibes. ", angle, TONE);
  assert.ok(prompt.startsWith("Create a finished, original advertisement for the product shown in [1]."), prompt);
  assert.ok(prompt.includes("Client brief: summer vibes."), prompt);
  assert.ok(prompt.indexOf("Client brief:") < prompt.indexOf("Creative territory"), "the brief comes before the territory");
  assert.ok(prompt.includes(`Creative territory for this ad: ${angle}.`), prompt);
  assert.ok(prompt.includes(`Its voice: ${TONE}.`), prompt);
  assert.ok(prompt.includes("Where it runs: anywhere from a phone feed to a printed page"), prompt);
  assert.ok(prompt.includes("find the single most compelling truth about this product"), prompt);
  assert.ok(prompt.includes("the hero is the exact product from [1]"), prompt);
  assert.ok(prompt.includes("inside the central square of the portrait frame"), "crop-safe for 1:1 and 4:5");
  assert.ok(prompt.includes("never a mockup of a phone, screen, app, post"), prompt);
  assert.ok(prompt.includes("No prices, discounts, numbers, specifications, claims, certifications, brand names, logos"), prompt);
  assert.ok(!prompt.includes("[2]"), "Generate has one reference image");
  assert.ok(!creativePrompt("put it on [2]", angle, TONE).includes("[2]"), "the user's words can't point at a reference");
  assert.throws(() => creativePrompt(" . ", angle, TONE));
});

test("a platform brief runs as a feed ad without the platform's name; quoted words are used exactly", () => {
  const [angle] = creativeAngles(KEY, 1);
  const social = creativePrompt("Create highly aesthetic instagram ads", angle, TONE);
  assert.ok(!/instagram/i.test(social), "the platform's name never reaches the image model");
  assert.ok(social.includes("Where it runs: social media feeds"), social);
  const bare = creativePrompt("instagram", angle, TONE);
  assert.ok(bare.includes("Client brief: nothing beyond where it runs, so find the idea in the product itself."), bare);
  const quoted = creativePrompt('headline "Sound Beyond", moody night', angle, TONE);
  assert.ok(quoted.includes('Copy: the headline is exactly "Sound Beyond", letter for letter'), quoted);
  assert.ok(!quoted.includes("Its voice:"), "the user's words replace the voice");
});

test("a creative prompt names the product and its category from the insight, and the longest one fits", () => {
  const insight = {
    product: "pink glass perfume bottle with a silver bow",
    category: "beauty",
    colours: ["pink", "silver"],
    materials: ["glass"],
    lifestyleSetting: "",
    backdropColour: "",
    ideas: [],
  };
  const prompt = creativePrompt("summer", creativeAngles(KEY, 1)[0], TONE, insight);
  assert.ok(prompt.includes("for the pink glass perfume bottle with a silver bow shown in [1]."), prompt);
  assert.ok(prompt.includes("colours (pink and silver), materials (glass)"), prompt);
  assert.ok(prompt.includes("who it is for; it is a beauty product)"), prompt);
  assert.ok(!creativePrompt("summer", creativeAngles(KEY, 1)[0], TONE, { ...insight, category: "other" }).includes("; it is "));
  const longest = { ...insight, product: "p".repeat(80), colours: Array(4).fill("c".repeat(24)), materials: Array(4).fill("m".repeat(24)) };
  const longBrief = `"${"h".repeat(80)}" "${"s".repeat(80)}" ${"b".repeat(330)}`;
  for (const angle of CREATIVE_ANGLES) {
    for (const tone of COPY_TONES) {
      assert.ok(creativePrompt("b".repeat(500), angle, tone, longest).length <= SENT_PROMPT_MAX);
      assert.ok(creativePrompt(longBrief, angle, tone, longest).length <= SENT_PROMPT_MAX);
    }
  }
  const prompts = creativePrompts("summer", KEY, 4, insight);
  assert.equal(new Set(prompts).size, 4, "each ad of a press gets its own prompt");
  assert.deepEqual(creativePrompts("summer", KEY, 4, insight), prompts, "the same press gets the same prompts");
});
