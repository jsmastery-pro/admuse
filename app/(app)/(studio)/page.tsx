import { Suspense } from "react";
import { NewChat } from "@/components/studio/new-chat";
import { PreviewSkeleton } from "@/components/studio/skeletons";
import { StudioPanel } from "@/components/studio/studio-panel";
import { getEntitlements, requireWorkspace } from "@/lib/auth";
import { getUsage } from "@/lib/data/usage";

async function NewChatForUser() {
  const { workspaceId } = await requireWorkspace();
  return <NewChat usage={await getUsage(workspaceId, await getEntitlements())} />;
}

/** `/`: a new chat. Usage decides how many variations Generate may ask for. */
export default function NewChatPage() {
  return (
    <Suspense
      fallback={
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[1fr_30rem]">
          <StudioPanel label="New chat">
            <p className="sr-only" role="status">
              Loading
            </p>
            <PreviewSkeleton />
          </StudioPanel>
          <StudioPanel label="Preview" className="hidden md:block">
            <PreviewSkeleton />
          </StudioPanel>
        </div>
      }
    >
      <NewChatForUser />
    </Suspense>
  );
}
