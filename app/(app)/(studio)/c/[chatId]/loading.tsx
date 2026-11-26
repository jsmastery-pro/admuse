import { ConversationSkeleton, PreviewSkeleton } from "@/components/studio/skeletons";
import { StudioPanel } from "@/components/studio/studio-panel";

/** Shown at once while the chat loads; same two panels, sand shapes inside. */
export default function ChatLoading() {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:min-h-0 lg:grid-cols-[1fr_30rem] lg:grid-rows-[minmax(0,1fr)]">
      <StudioPanel label="Conversation">
        <p className="sr-only" role="status">
          Loading the chat
        </p>
        <ConversationSkeleton />
      </StudioPanel>
      <StudioPanel label="Preview">
        <PreviewSkeleton />
      </StudioPanel>
    </div>
  );
}
