import type { Ad, AdAction } from "@/lib/data/types";

const ads = (n: number) => `${n} ${n === 1 ? "ad" : "ads"}`;

/** What each edit says while it works (plan 09). Generate counts its ads instead. */
const WORKING: Record<Exclude<AdAction, "generate">, string> = {
  edit: "Editing",
  background: "Replacing the background",
  remove: "Removing it",
};

/** …and what it is called when it fails. */
const NOUN: Record<Exclude<AdAction, "generate">, string> = {
  edit: "edit",
  background: "new background",
  remove: "removal",
};

/**
 * The assistant's sentence for one request's ads, derived from their statuses.
 * The database stores statuses, never sentences, so this is the only place
 * that decides what each state says.
 */
export function statusLine(list: Ad[], action: AdAction = "generate"): string {
  const count = (status: Ad["status"]) => list.filter((ad) => ad.status === status).length;
  const queued = count("queued");
  const running = count("running");
  const succeeded = count("succeeded");
  const failed = count("failed");

  // "Not charged" stays true when lesson 10 charges: a failed job is refunded in the same transaction.
  const notCharged = `you weren't charged${failed === 1 ? "" : " for them"}.`;

  if (action !== "generate") {
    // An edit makes one new version.
    if (running > 0) return `${WORKING[action]} · about a minute`;
    if (queued > 0) return "Waiting to start";
    if (failed > 0 && succeeded === 0) return `The ${NOUN[action]} failed · ${notCharged}`;
    return "Here's the new version.";
  }

  if (running > 0) return `Generating ${ads(running + queued)} · about a minute`;
  if (queued > 0) return `Waiting to start · ${ads(queued)}`;
  if (failed > 0 && succeeded === 0) return `${failed === 1 ? "The ad" : `All ${failed} ads`} failed · ${notCharged}`;
  if (failed > 0) return `Here ${succeeded === 1 ? "is" : "are"} ${ads(succeeded)}. ${failed} failed · ${notCharged}`;
  return `Here ${succeeded === 1 ? "is" : "are"} ${ads(succeeded)}.`;
}

/** Ads still on their way (waiting or generating). */
export function inFlight(list: Ad[]) {
  return list.some((ad) => ad.status === "queued" || ad.status === "running");
}

/** Ads or their 16:9 fills still on their way: the studio keeps asking about these (plan 10). */
export function busy(list: Ad[]) {
  return inFlight(list) || list.some((ad) => ad.fill === "queued" || ad.fill === "running");
}
