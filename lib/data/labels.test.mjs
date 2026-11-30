// node --test lib/data/labels.test.mjs — Node 24 runs the TypeScript file directly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { downloadName, nameAds, slug } from "./labels.ts";

const ad = (id, parentId = null, status = "succeeded") => ({ id, parentId, status });

// Two originals; ad a has an edit b, an edit of b (c), a failed edit, and a pending edit.
const CHAT = [ad("a"), ad("z"), ad("b", "a"), ad("c", "b"), ad("f", "a", "failed"), ad("p", "c", "running")];

test("originals are numbered in chat order; a lone ad has no version", () => {
  const names = nameAds(CHAT);
  assert.equal(names.labelFor("a"), "Ad 1 · V1");
  assert.equal(names.labelFor("z"), "Ad 2");
  assert.deepEqual(names.nameOf("z"), { ad: 2, version: null, failedEdit: false });
});

test("versions count the whole family oldest first, at any depth, pending included", () => {
  const names = nameAds(CHAT);
  assert.equal(names.labelFor("b"), "Ad 1 · V2");
  assert.equal(names.labelFor("c"), "Ad 1 · V3");
  assert.equal(names.labelFor("p"), "Ad 1 · V4");
  assert.deepEqual(names.familyOf("c").map((x) => x.id), ["a", "b", "c", "p"]);
});

test("a failed edit is no version", () => {
  const names = nameAds(CHAT);
  assert.equal(names.labelFor("f"), "Ad 1 · failed edit");
  assert.deepEqual(names.nameOf("f"), { ad: 1, version: null, failedEdit: true });
  assert.ok(!names.familyOf("a").some((x) => x.id === "f"));
});

test("an unknown id has no name", () => {
  const names = nameAds(CHAT);
  assert.equal(names.labelFor("nope"), "Ad ?");
  assert.equal(names.nameOf("nope"), null);
  assert.deepEqual(names.familyOf("nope"), []);
});

test("slug folds accents, keeps a-z0-9 and hyphens, and cuts at a word", () => {
  assert.equal(slug("Cold brew on a marble counter, at dawn!"), "cold-brew-on-a-marble-counter-at-dawn");
  assert.equal(slug("Café crème über Straße"), "cafe-creme-uber-strasse");
  assert.equal(slug("¿¡…!?"), "admuse");
  const long = slug("A perfume bottle on white silk in soft morning light, minimal and luxurious");
  assert.equal(long, "a-perfume-bottle-on-white-silk-in-soft-morning");
  assert.ok(long.length <= 50);
  assert.match(slug("x".repeat(80)), /^x{50}$/);
});

test("downloadName adds the label and the format", () => {
  assert.equal(downloadName("Cold brew", { ad: 2, version: 3, failedEdit: false }, "4:5"), "cold-brew-ad-2-v3-4x5");
  assert.equal(downloadName("Cold brew", { ad: 1, version: null, failedEdit: false }, "16:9"), "cold-brew-ad-1-16x9");
  assert.match(downloadName("Ünïcødé & ✨ things", { ad: 1, version: null, failedEdit: false }, "1:1"), /^[a-z0-9-]+$/);
});
