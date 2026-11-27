"use client";

import { catchError, type ErrorInfo } from "next/error";
import { focusRing } from "@/components/ui/styles";

/**
 * A small error boundary for one piece of a layout that reads data (the sidebar's chat
 * list, the header's usage pill). `error.tsx` only covers the page below its layout, so
 * without this a failed read in the layout takes down the whole screen. With it, that
 * piece says so in a line, and the rest of the studio keeps working.
 *
 * `catchError` (Next 16) lets `notFound()` and `redirect()` pass through, and `retry()`
 * re-fetches just this part.
 */
function InlineErrorFallback({ message }: { message: string }, { retry }: ErrorInfo) {
  return (
    <p role="alert" className="px-2 py-3 text-sm text-ink-muted">
      {message}{" "}
      <button type="button" onClick={() => retry()} className={`rounded-full font-medium text-ink underline ${focusRing}`}>
        Try again
      </button>
    </p>
  );
}

export const InlineError = catchError(InlineErrorFallback);
