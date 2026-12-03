import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { StudioPanel } from "@/components/studio/studio-panel";

/** Missing and not-yours look exactly the same (invariant 1). */
export default function ChatNotFound() {
  return (
    <StudioPanel label="Chat not found" innerClassName="flex flex-col items-center justify-center gap-4 text-center">
      <h1 className="font-display text-h2 font-bold uppercase tracking-display">This chat doesn&apos;t exist</h1>
      <p className="text-ink-muted">It may have been deleted, the link may be wrong, or it may belong to a team: switch to that team and open it again.</p>
      <Link href="/" className={buttonStyles("action")}>
        <Plus aria-hidden className="size-4" strokeWidth={2} />
        New chat
      </Link>
    </StudioPanel>
  );
}
