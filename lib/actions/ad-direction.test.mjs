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
  "Product: keep the product exactly as it appears in [1]",
  "Scene: ",
  "Lighting: ",
  "Camera: ",
  "Composition: ",
  "kept free for a headline",
  "Finish: photorealistic",
  "No added text, letters, numbers, logos, watermarks",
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
  assert.deepEqual(keys, ["studio-v1", "lifestyle-v1", "bold-colour-v1", "low-key-v1"]);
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
  assert.equal(headlineSpace("low-key-v1"), "left");
  assert.equal(headlineSpace(null), null);
  assert.equal(headlineSpace("nope-v1"), null);
  assert.equal(headlineSpace("constructor"), null);
});
