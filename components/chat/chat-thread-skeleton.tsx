import { Skeleton } from "@/components/ui/skeleton"

/**
 * The open conversation while it loads: header, uneven bubbles on alternating
 * sides, composer at the bottom.
 *
 * One component for both loading steps of the thread route (the route's
 * loading.tsx while the page code arrives, then the page itself while the
 * messages load). They used to draw two different skeletons, so opening a
 * chat showed one shape, then a second, then the thread.
 */
export function ChatThreadSkeleton() {
  // Deliberately uneven: real messages are not all one length, and a column of
  // identical widths reads as a loading bar rather than a conversation.
  const bubbles = [
    { incoming: true, width: "w-48" },
    { incoming: false, width: "w-64" },
    { incoming: true, width: "w-40" },
    { incoming: false, width: "w-52" },
    { incoming: true, width: "w-56" },
  ]

  return (
    <div className="flex h-full flex-col" aria-busy="true" aria-live="polite">
      {/* Contact header */}
      <div className="flex items-center gap-3 min-h-[3.75rem] border-b border-border-subtle bg-card px-4">
        <Skeleton className="h-10 w-10 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>

      <div className="chat-thread-ground flex-1 space-y-4 overflow-hidden p-4">
        {bubbles.map((bubble, i) => (
          <div key={i} className={bubble.incoming ? "flex" : "flex justify-end"}>
            <Skeleton className={`h-12 rounded-lg ${bubble.width} max-w-[75%]`} />
          </div>
        ))}
      </div>

      {/* Composer */}
      <div className="chat-thread-ground p-2">
        <Skeleton className="h-11 w-full rounded-full" />
      </div>

      <span className="sr-only">Loading conversation…</span>
    </div>
  )
}
