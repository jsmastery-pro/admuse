"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StudioPanel } from "@/components/studio/studio-panel";

/** A page in the studio failed to load. The header and sidebar stay usable. */
export default function StudioError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <StudioPanel label="Error" innerClassName="flex flex-col items-center justify-center gap-4 text-center">
      <h1 className="font-display text-h2 font-bold uppercase tracking-display">Couldn&apos;t load this chat</h1>
      <p className="text-ink-muted">Something went wrong while loading it.</p>
      <Button variant="action" icon={RotateCcw} onClick={() => retry()}>
        Try again
      </Button>
    </StudioPanel>
  );
}
