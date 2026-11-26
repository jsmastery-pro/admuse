import type { Ad } from "@/lib/data/types";

const ads = (n: number) => `${n} ${n === 1 ? "ad" : "ads"}`;

/**
 * The assistant's sentence for one prompt's ads, derived from their statuses.
 * The database stores statuses, never sentences, so this is the only place
 * that decides what each state says.
 */
export function statusLine(list: Ad[]): string {
  const count = (status: Ad["status"]) => list.filter((ad) => ad.status === status).length;
  const queued = count("queued");
  const running = count("running");
  const succeeded = count("succeeded");
  const failed = count("failed");

  if (running > 0) return `Generating ${ads(running + queued)} · about 30 s`;
  if (queued > 0) return `Waiting to start · ${ads(queued)}`;

  const refunded = `${failed === 1 ? "the generation was" : "the generations were"} refunded.`;
  if (failed > 0 && succeeded === 0) return `${failed === 1 ? "The ad" : `All ${failed} ads`} failed · ${refunded}`;
  if (failed > 0) return `Here ${succeeded === 1 ? "is" : "are"} ${ads(succeeded)}. ${failed} failed · ${refunded}`;
  return `Here ${succeeded === 1 ? "is" : "are"} ${ads(succeeded)}.`;
}

/** Ads still on their way (waiting or generating). */
export function inFlight(list: Ad[]) {
  return list.some((ad) => ad.status === "queued" || ad.status === "running");
}
