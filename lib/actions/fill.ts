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
 * Credits per fill. AGENTS.md prices 16:9 fill at 1 (once per version); 0 until lesson 10
 * adds the charge, like every other job: the job records what it cost, a failure refunds it.
 */
export const FILL_COST = 0;
