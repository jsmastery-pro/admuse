/**
 * The Generate pill: what it costs. What it asks the image model lives in
 * `ad-direction.ts` (plan 08).
 * `lib/actions/` is the one place that maps a pill to its provider call and its price.
 */

/**
 * Credits per variation. 0 until lesson 10 adds the charge (plan 07, user's choice):
 * jobs record what they cost, and a failed job refunds exactly that, so lesson 10
 * only changes this number and adds the conditional charge.
 */
export const GENERATE_COST_PER_VARIATION = 0;
