/**
 * The Edit, Background and Remove pills (plan 09): which Cloudinary engine each one uses,
 * what it costs, and the exact request saved on its job. The words of every request come
 * from `ad-direction.ts`; this file only picks which one.
 *
 *   Edit        image_to_image (Image Generation API): free-form, needs a general model.
 *   Background  e_gen_background_replace: keeps the product's pixels, replaces the rest.
 *   Remove      e_gen_remove: takes out what the user names, and its shadow.
 */
import { backgroundEffect, cleanBrief, editPrompt, effectWords, removeEffect, seedFor } from "./ad-direction";

export const EDIT_ACTIONS = ["edit", "background", "remove"] as const;
export type EditAction = (typeof EDIT_ACTIONS)[number];

export type Engine = "image_to_image" | "effect";

export const EDITS: Record<EditAction, { engine: Engine; textRequired: boolean }> = {
  edit: { engine: "image_to_image", textRequired: true },
  background: { engine: "effect", textRequired: false },
  remove: { engine: "effect", textRequired: true },
};

/**
 * Generations per Edit, Background or Remove (AGENTS.md: 1). Charged when the job is
 * queued (plan 12); the job records its cost, and a failure refunds exactly that.
 */
export const EDIT_COST = 1;

/** Would these words make a request? Edit and Remove need words that survive cleaning. */
export function hasUsableWords(action: EditAction, userWords: string): boolean {
  if (!EDITS[action].textRequired) return true;
  return (action === "edit" ? cleanBrief(userWords) : effectWords(userWords)).length > 0;
}

/** The request saved on the job (`Generation.prompt`) and sent unchanged by the runner. */
export function editRequest(action: EditAction, userWords: string, idempotencyKey: string): string {
  if (action === "edit") return editPrompt(userWords);
  if (action === "background") return backgroundEffect(userWords, seedFor(idempotencyKey));
  return removeEffect(userWords);
}
