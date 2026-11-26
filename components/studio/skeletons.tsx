/** Loading placeholders: sand shapes where content will be. No spinners, no progress bars. */

const block = "rounded-tile bg-sand motion-safe:animate-pulse";

export function ChatListSkeleton() {
  return (
    <div aria-hidden className="space-y-3 py-1">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-4 p-2">
          <div className={`size-16 shrink-0 ${block}`} />
          <div className="flex-1 space-y-2">
            <div className={`h-4 w-3/4 ${block}`} />
            <div className={`h-3 w-1/3 ${block}`} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ConversationSkeleton() {
  return (
    <div aria-hidden className="space-y-6">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-4">
          <div className="size-10 shrink-0 rounded-full bg-sand motion-safe:animate-pulse" />
          <div className={`h-20 flex-1 ${block}`} />
        </div>
      ))}
    </div>
  );
}

export function PreviewSkeleton() {
  return <div aria-hidden className={`aspect-4/5 w-full ${block}`} />;
}
