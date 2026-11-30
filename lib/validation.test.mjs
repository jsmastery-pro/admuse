// node --test lib/validation.test.mjs — Node 24 runs the TypeScript file directly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chatTitle, checkEmail, checkFullName, checkHeadline, cleanHeadline, safeReturnPath, splitFullName } from "./validation.ts";

const ORIGIN = "http://localhost:3000";

test("safeReturnPath keeps our own paths", () => {
  assert.equal(safeReturnPath("http://localhost:3000/c/chat_perfume", ORIGIN), "/c/chat_perfume");
  assert.equal(safeReturnPath("/c/abc?x=1#y", ORIGIN), "/c/abc?x=1#y");
});

test("safeReturnPath refuses other origins and odd schemes", () => {
  for (const bad of ["https://example.com/", "//example.com/x", "javascript:alert(1)", "http://localhost:3001/", "http://[bad"]) {
    assert.equal(safeReturnPath(bad, ORIGIN), "/", bad);
  }
});

test("safeReturnPath never returns to the auth pages, and defaults to /", () => {
  assert.equal(safeReturnPath("/sign-in?redirect_url=/x", ORIGIN), "/");
  assert.equal(safeReturnPath("/sign-up/sso-callback", ORIGIN), "/");
  assert.equal(safeReturnPath(null, ORIGIN), "/");
  assert.equal(safeReturnPath("/sign-inside", ORIGIN), "/sign-inside");
});

test("splitFullName splits at the first space", () => {
  assert.deepEqual(splitFullName("  Ada   Lovelace King "), { firstName: "Ada", lastName: "Lovelace King" });
  assert.deepEqual(splitFullName("Cher"), { firstName: "Cher", lastName: "" });
});

test("checkFullName and checkEmail", () => {
  assert.equal(checkFullName(" "), "Enter your name.");
  assert.equal(checkFullName("x".repeat(101)), "Keep it to 100 characters or fewer.");
  assert.equal(checkFullName("Ada"), null);
  assert.equal(checkEmail("ada@example"), "Enter a valid email address.");
  assert.equal(checkEmail("ada@example.com"), null);
});

test("chatTitle keeps a short prompt, on one line", () => {
  assert.equal(chatTitle("  Perfume on\n white   silk "), "Perfume on white silk");
});

test("chatTitle cuts a long prompt at a word boundary within 60 characters", () => {
  const prompt = "Sunlit marble countertop with lemons and a glass bottle of olive oil, soft morning light";
  const title = chatTitle(prompt);
  assert.equal(title, "Sunlit marble countertop with lemons and a glass bottle of…");
  assert.ok(title.length <= 61);
});

test("chatTitle cuts a single long word mid-word and drops trailing punctuation", () => {
  assert.equal(chatTitle("x".repeat(100)), `${"x".repeat(60)}…`);
  assert.equal(chatTitle(`${"word ".repeat(11)}, more words here`), `${"word ".repeat(11).trim()}…`);
});

test("cleanHeadline makes one trimmed line", () => {
  assert.equal(cleanHeadline("  Cold   brew,\n reimagined  "), "Cold brew, reimagined");
  assert.equal(cleanHeadline("Café"), "Café");
  assert.equal(cleanHeadline("   "), "");
});

test("checkHeadline allows what probe:headline rendered", () => {
  for (const ok of [
    "",
    "Cold brew, reimagined",
    "Mix 50/50 for 100% joy",
    "Why wait? It's here.",
    "Rock & roll – ‘fresh’ (now)",
    "Café crème über Straße",
    "#1 for $20, €18 or £16",
    '"Quoted" + plus: semi; done',
    "Wow! “Smart” quotes",
    "สวัสดี Việt Nam",
    "x".repeat(80),
  ]) {
    assert.equal(checkHeadline(ok), null, ok);
  }
});

test("checkHeadline refuses emoji, scripts the font can't draw, and long text", () => {
  for (const bad of ["Hello 👋", "Привет мир", "日本語の広告", "a<b>", "x".repeat(81)]) {
    assert.notEqual(checkHeadline(bad), null, bad);
  }
});
