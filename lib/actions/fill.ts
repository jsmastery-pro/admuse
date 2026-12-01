/**
 * The Extend to 16:9 pill (plan 10): what it costs and which engine runs it. Its request
 * (`fill-v1`) lives in `ad-direction.ts` with every other request we send.
 *
 * A fill is Cloudinary's `b_gen_fill`, a transformation made the first time its URL is
 * asked for, so it runs on plan 09's effect engine (HEAD until ready, then store).
 */
import type { Engine } from "./edit";

export const FILL_ENGINE: Engine = "effect";

/**
 * Generations per 16:9 fill (AGENTS.md: 1, once per version). Charged when the job is
 * queued (plan 12); a press that finds an existing fill pays nothing, a failure refunds it.
 */
export const FILL_COST = 1;
