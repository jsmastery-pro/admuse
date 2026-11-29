// node --test lib/actions/ad-direction.test.mjs — Node 24 runs the TypeScript file directly.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DIRECTIONS,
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
