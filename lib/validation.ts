/**
 * Input limits from AGENTS.md, in one place. The browser checks them now for
 * quick feedback; the server actions will check the same numbers with zod,
 * because a browser check is only a convenience, never a guarantee.
 */

export const PROMPT_MAX = 500;
export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Returns an error message, or null when the prompt is fine. */
export function checkPrompt(prompt: string): string | null {
  const length = prompt.trim().length;
  if (length === 0) return "Describe the ad first.";
  if (length > PROMPT_MAX) return `Keep it to ${PROMPT_MAX} characters or fewer (now ${length}).`;
  return null;
}

export const TITLE_MAX = 60;

/**
 * A new chat's title: its first prompt, on one line, cut at the last word boundary
 * within 60 characters (an ellipsis marks the cut). A single very long word is cut
 * mid-word. Always 1 to 61 characters for a valid prompt; the database allows 1 to 80.
 */
export function chatTitle(prompt: string): string {
  const text = prompt.trim().replace(/\s+/g, " ");
  if (text.length <= TITLE_MAX) return text;
  const cut = text.slice(0, TITLE_MAX + 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : text.slice(0, TITLE_MAX)).replace(/[\s.,;:!?-]+$/, "")}…`;
}

/** Returns an error message, or null when the file is an allowed photo. */
export function checkUpload(file: { type: string; size: number } | null): string | null {
  if (!file) return "Add a product photo first.";
  if (!(UPLOAD_TYPES as readonly string[]).includes(file.type)) return "Use a JPG, PNG or WebP photo.";
  if (file.size > UPLOAD_MAX_BYTES) return "That photo is over 10 MB.";
  return null;
}

/* Sign-in and sign-up (plan 04). Clerk checks credentials; these only catch typos early. */

export const NAME_MAX = 100;

/** Returns an error message, or null when the full name is fine. */
export function checkFullName(name: string): string | null {
  const length = name.trim().length;
  if (length === 0) return "Enter your name.";
  if (length > NAME_MAX) return `Keep it to ${NAME_MAX} characters or fewer.`;
  return null;
}

/** Returns an error message, or null when the email looks like one. Clerk does the real check. */
export function checkEmail(email: string): string | null {
  if (email.trim().length === 0) return "Enter your email address.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "Enter a valid email address.";
  return null;
}

/** Clerk stores a first and a last name; the design asks for one Full name. Split at the first space. */
export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const [firstName = "", ...rest] = fullName.trim().split(/\s+/);
  return { firstName, lastName: rest.join(" ") };
}

/**
 * Where to go after signing in: the proxy's `redirect_url`, but only a path on our
 * own origin, so a crafted link can't send someone elsewhere (no open redirect).
 * Anything else, including the auth pages themselves, goes to `/`.
 */
export function safeReturnPath(redirectUrl: string | null | undefined, origin: string): string {
  if (!redirectUrl) return "/";
  let url: URL;
  try {
    url = new URL(redirectUrl, origin);
  } catch {
    return "/";
  }
  if (url.origin !== origin) return "/";
  if (/^\/sign-(in|up)(\/|$)/.test(url.pathname)) return "/";
  return `${url.pathname}${url.search}${url.hash}`;
}

/* Headlines (plan 10). Cloudinary draws them as a text layer; `npm run probe:headline` proves the set. */

export const HEADLINE_MAX = 80;

/**
 * What Chakra Petch can draw and Cloudinary signs and renders: Latin letters (Vietnamese
 * too) and Thai, digits, spaces and this punctuation. Cyrillic, CJK and other scripts come
 * back as empty boxes (the font has no glyphs), and emoji are refused (400).
 */
const HEADLINE_TEXT = /^[\p{Script=Latin}\p{Script=Thai}\p{M}\p{Nd} .,!?'’‘"“”&\-–:;()%/+#$€£]*$/u;

/** One line, single spaces, trimmed, composed (NFC). Empty means "no headline". */
export function cleanHeadline(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** Returns an error message, or null when the headline (already cleaned) can be drawn. */
export function checkHeadline(headline: string): string | null {
  if (headline.length > HEADLINE_MAX) return `Keep it to ${HEADLINE_MAX} characters or fewer (now ${headline.length}).`;
  if (!HEADLINE_TEXT.test(headline)) return "Headlines can use Latin or Thai letters, numbers and simple punctuation.";
  return null;
}
