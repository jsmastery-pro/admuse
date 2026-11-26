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

/** Returns an error message, or null when the file is an allowed photo. */
export function checkUpload(file: { type: string; size: number } | null): string | null {
  if (!file) return "Add a product photo first.";
  if (!(UPLOAD_TYPES as readonly string[]).includes(file.type)) return "Use a JPG, PNG or WebP photo.";
  if (file.size > UPLOAD_MAX_BYTES) return "That photo is over 10 MB.";
  return null;
}
