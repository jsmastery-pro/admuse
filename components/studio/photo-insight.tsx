import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PhotoInsightView } from "@/app/(app)/(studio)/actions";

/** Where reading the photo stands: idle (nothing shown), reading, read, or nothing usable (nothing shown). */
export type InsightState = { status: "idle" } | { status: "reading" } | { status: "read"; insight: PhotoInsightView };

/**
 * What AI Vision saw in the photo, and three one-tap brief ideas (plan 14). Status is
 * text and the ideas are pills (AGENTS.md: the chat is the interface). If the photo
 * couldn't be read, this shows nothing and the form works as before.
 */
export function PhotoInsight({ state, onIdea, disabled }: { state: InsightState; onIdea: (idea: string) => void; disabled?: boolean }) {
  if (state.status === "idle") return null;
  if (state.status === "reading") {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
        <Sparkles aria-hidden className="size-4 animate-pulse" strokeWidth={1.75} />
        Reading your photo…
      </p>
    );
  }
  const { product, ideas } = state.insight;
  return (
    <div role="status" className="flex flex-col gap-3">
      <p className="text-sm">
        <span className="text-ink-muted">Looks like:</span> <span className="font-medium">{product}</span>
      </p>
      {ideas.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display text-sm font-medium uppercase tracking-label">Ideas</span>
          {ideas.map((idea) => (
            <Button key={idea} variant="ghost" size="sm" onClick={() => onIdea(idea)} disabled={disabled}>
              {idea}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
