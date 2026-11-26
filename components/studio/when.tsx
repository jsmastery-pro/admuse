"use client";

import { useSyncExternalStore } from "react";

/** Today → "10:24"; earlier → "Oct 26". In `timeZone` (undefined = the viewer's own). */
function label(iso: string, timeZone?: string) {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  if (day.format(date) === day.format(new Date())) {
    return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  }
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" }).format(date);
}

const subscribe = () => () => {};

/**
 * A timestamp in the viewer's time zone. The server can't know that zone, so it
 * renders UTC and the browser swaps in local time right after hydration, without
 * a mismatch (that's what useSyncExternalStore's server snapshot is for).
 */
export function When({ iso, className }: { iso: string; className?: string }) {
  const text = useSyncExternalStore(
    subscribe,
    () => label(iso),
    () => label(iso, "UTC"),
  );
  return (
    <time dateTime={iso} className={className}>
      {text}
    </time>
  );
}
