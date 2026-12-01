/**
 * The Generate pill: what it costs. What it asks the image model lives in
 * `ad-direction.ts` (plan 08).
 * `lib/actions/` is the one place that maps a pill to its provider call and its price.
 */

/**
 * Generations per variation (AGENTS.md: Generate = 1 per variation). Charged in the
 * transaction that queues the jobs (plan 12); each job records its cost, and a failed
 * job refunds exactly that.
 */
export const GENERATE_COST_PER_VARIATION = 1;
