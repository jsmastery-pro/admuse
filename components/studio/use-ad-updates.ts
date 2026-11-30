"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import type { Ad, AssistantMessage } from "@/lib/data/types";
import { inFlight } from "./status-line";

const POLL_MS = 2_000;
const REQUEST_TIMEOUT_MS = 10_000;

/** What the status route answers, checked before the UI uses it (invariant 9). */
const Rendition = z.object({ url: z.string(), downloadUrl: z.string(), width: z.number(), height: z.number() });
const AdsAnswer = z.object({
  ads: z.array(
    z.object({
      id: z.string(),
      status: z.enum(["queued", "running", "succeeded", "failed"]),
      action: z.enum(["generate", "edit", "background", "remove"]),
      parentId: z.string().nullable(),
      alt: z.string(),
      formats: z.object({ "1:1": Rendition, "4:5": Rendition, "16:9": Rendition }).nullable(),
    }),
  ),
});

type Answer = { messageId: string; ads: Ad[] | "gone" } | null;

async function fetchAds(messageId: string): Promise<Answer> {
  try {
    const response = await fetch(`/api/messages/${encodeURIComponent(messageId)}/ads`, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    // Not found (or not ours): stop asking about it.
    if (response.status === 404) return { messageId, ads: "gone" };
    if (!response.ok) return null;
    const parsed = AdsAnswer.safeParse(await response.json());
    return parsed.success ? { messageId, ads: parsed.data.ads } : null;
  } catch {
    return null; // offline or slow: the next tick tries again
  }
}

/**
 * Live ad statuses for a chat's replies (plan 07). While any ad of a reply is waiting
 * or generating, ask the narrow status route for that reply every 2 s, and use its
 * answer instead of the server-rendered one. The database stays the source of truth:
 * a reload shows the same states.
 *
 * When the last ad lands, refresh the page's server data once (the selection, and the
 * usage pill once lesson 10 charges). `onSucceeded` hears about each newly finished ad
 * (with its `parentId`, so the studio can switch from a version to its new edit).
 */
export function useAdUpdates(
  replies: AssistantMessage[],
  onSucceeded: (ad: Ad) => void,
): AssistantMessage[] {
  const router = useRouter();
  const [updates, setUpdates] = useState<Record<string, Ad[]>>({});
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const [tick, setTick] = useState(0);

  const live = useMemo(
    () => replies.map((reply) => (updates[reply.messageId] ? { ...reply, ads: updates[reply.messageId] } : reply)),
    [replies, updates],
  );

  // The replies to ask about, as a stable string so the effect only restarts when it changes.
  const pending = live
    .filter((reply) => inFlight(reply.ads) && !gone.has(reply.messageId))
    .map((reply) => reply.messageId)
    .join(",");

  const liveRef = useRef(live);
  const onSucceededRef = useRef(onSucceeded);
  useEffect(() => {
    liveRef.current = live;
    onSucceededRef.current = onSucceeded;
  });

  useEffect(() => {
    if (!pending) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const answers = await Promise.all(pending.split(",").map(fetchAds));
      if (cancelled) return;

      const before = new Map(liveRef.current.flatMap((reply) => reply.ads.map((ad) => [ad.id, ad.status] as const)));
      const next: Record<string, Ad[]> = {};
      const lost: string[] = [];
      for (const answer of answers) {
        if (!answer) continue;
        if (answer.ads === "gone") lost.push(answer.messageId);
        else next[answer.messageId] = answer.ads;
      }
      if (Object.keys(next).length > 0) setUpdates((current) => ({ ...current, ...next }));
      if (lost.length > 0) setGone((current) => new Set([...current, ...lost]));
      for (const ad of Object.values(next).flat()) {
        if (ad.status === "succeeded" && before.get(ad.id) !== "succeeded") onSucceededRef.current(ad);
      }
      setTick((n) => n + 1); // ask again in 2 s, even if nothing changed
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pending, tick]);

  // Everything landed: let the server render the finished chat once.
  const wasPending = useRef(pending);
  useEffect(() => {
    if (wasPending.current && !pending) router.refresh();
    wasPending.current = pending;
  }, [pending, router]);

  return live;
}
