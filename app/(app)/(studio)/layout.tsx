import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ChevronDown, Plus } from "lucide-react";
import { Barcode } from "@/components/ui/barcode";
import { buttonStyles } from "@/components/ui/button";
import { focusRing, thinScrollbar } from "@/components/ui/styles";
import { ChatNav } from "@/components/studio/chat-nav";
import { InlineError } from "@/components/studio/inline-error";
import { ChatListSkeleton } from "@/components/studio/skeletons";
import { StudioPanel } from "@/components/studio/studio-panel";
import { TeamSwitcher } from "@/components/studio/team-switcher";
import { getEntitlements, requireWorkspace } from "@/lib/auth";
import { historySince } from "@/lib/entitlements";
import { listChats } from "@/lib/data/chats";
import { AccountMenu } from "../_components/account-menu";
import { SiteHeader } from "../_components/site-header";

async function RecentChats() {
  const { workspaceId } = await requireWorkspace();
  const entitlements = await getEntitlements();
  // The clock decides what Free still lists (plan 12): read it per request.
  await connection();
  return <ChatNav chats={await listChats(workspaceId, historySince(entitlements, new Date()))} />;
}

const newChat = (
  <Link href="/" className={buttonStyles("ghost", "w-full")}>
    <Plus aria-hidden className="size-5" strokeWidth={2} />
    New chat
  </Link>
);

const recentLabel = "font-display text-sm font-medium uppercase tracking-label text-ink-muted";

/**
 * The studio: chats on the left, the page (conversation + preview) beside them.
 * Below 1280 px the sidebar folds into one row: New chat, and a native
 * <details> that opens the same list (no JavaScript needed).
 */
export default function StudioLayout({ children }: LayoutProps<"/">) {
  return (
    // On desktop the studio fills the window; its panels scroll inside.
    <div className="mx-auto flex w-full max-w-360 flex-1 flex-col gap-6 p-4 md:p-6 xl:h-dvh xl:flex-none">
      <SiteHeader active="studio" />
      <div className="grid gap-4 xl:min-h-0 xl:flex-1 xl:grid-cols-[19rem_1fr] xl:grid-rows-[minmax(0,1fr)]">
        <StudioPanel label="Chats" className="hidden xl:block" innerClassName="flex flex-col">
          {newChat}
          <h2 className={`mt-8 border-b border-line-soft pb-3 ${recentLabel}`}>Recent</h2>
          <div className={`relative -mx-2 mt-2 min-h-0 flex-1 overflow-y-auto px-2 ${thinScrollbar}`}>
            <InlineError message="Couldn't load your chats.">
              <Suspense fallback={<ChatListSkeleton />}>
                <RecentChats />
              </Suspense>
            </InlineError>
          </div>
          <Barcode value="ADMUSE-STUDIO-CHAT-HISTORY-2026" size="h-5 w-32" className="mt-4" />
          <div className="mt-4 space-y-2 border-t border-line-soft pt-4">
            {/* Plan 19: Personal or a team; the chats above are that workspace's. */}
            <TeamSwitcher place="sidebar" />
            <AccountMenu place="sidebar" />
          </div>
        </StudioPanel>

        <nav aria-label="Chats" className="flex flex-col gap-3 xl:hidden">
          <div className="w-full sm:w-56">{newChat}</div>
          {/* Phones: the header has no room for the team switcher, so it sits here. */}
          <div className="sm:hidden">
            <TeamSwitcher place="sidebar" />
          </div>
          <details className="group rounded-panel border border-line">
            <summary
              className={`flex cursor-pointer list-none items-center justify-between rounded-panel px-4 py-3 [&::-webkit-details-marker]:hidden ${recentLabel} ${focusRing}`}
            >
              Recent chats
              <ChevronDown aria-hidden className="size-5 transition group-open:rotate-180" strokeWidth={1.75} />
            </summary>
            <div className="border-t border-line-soft px-2 pb-2">
              <InlineError message="Couldn't load your chats.">
                <Suspense fallback={<ChatListSkeleton />}>
                  <RecentChats />
                </Suspense>
              </InlineError>
            </div>
          </details>
        </nav>

        {children}
      </div>
    </div>
  );
}
