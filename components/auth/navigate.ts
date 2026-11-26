"use client";

import { safeReturnPath } from "@/lib/validation";

/** Where this visit should end: the proxy's `redirect_url` if it's one of ours, else `/`. */
export function returnPath(): string {
  return safeReturnPath(new URLSearchParams(window.location.search).get("redirect_url"), window.location.origin);
}

type Navigate = (to: string) => void;

/**
 * The `navigate` callback for Clerk's `finalize()`. `decorateUrl` adds what Safari's
 * tracking protection needs and may return an absolute URL, which needs a full load.
 */
export function finishTo(push: Navigate) {
  return ({ decorateUrl }: { decorateUrl: (url: string) => string }) => {
    const url = decorateUrl(returnPath());
    if (url.startsWith("http")) window.location.href = url;
    else push(url);
  };
}
