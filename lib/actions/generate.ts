/**
 * The Generate pill: what it costs and what it asks the image model.
 * `lib/actions/` is the one place that maps a pill to its provider call and its price.
 */

/**
 * Credits per variation. 0 until lesson 10 adds the charge (plan 07, user's choice):
 * jobs record what they cost, and a failed job refunds exactly that, so lesson 10
 * only changes this number and adds the conditional charge.
 */
export const GENERATE_COST_PER_VARIATION = 0;

/**
 * The user's words, framed so the model keeps the product as it is and draws no text.
 * `[1]` is the first reference image: the product photo. Headlines are added later
 * as a free overlay, so the image itself must stay clean.
 */
export function adPrompt(userPrompt: string): string {
  const words = userPrompt.trim().replace(/\s+/g, " ").replace(/[.\s]+$/, "");
  return [
    "Advertising photograph of the product in [1].",
    `${words}.`,
    "Keep the product exactly as it appears in [1]: same shape, colours, label and text.",
    "No added logos, words or watermarks.",
  ].join(" ");
}
