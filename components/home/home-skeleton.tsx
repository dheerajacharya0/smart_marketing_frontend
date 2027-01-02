import { ChatThreadSkeleton } from "@/components/chat/chat-thread-skeleton"
import { ListPane, ListSkeleton } from "@/components/list-pane"
import { TwoPane } from "@/components/two-pane"
import { Skeleton } from "@/components/ui/skeleton"

/** Home before anything about it is known: the same list and chat, in outline. */
export function HomeSkeleton() {
  return (
    <TwoPane
      open={false}
      list={
        <ListPane
          top={
            <div className="space-y-2 border-b border-border-subtle px-4 pb-4 pt-4">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-6 w-52" />
            </div>
          }
        >
          <ListSkeleton label="Loading Home" />
        </ListPane>
      }
    >
      <ChatThreadSkeleton />
    </TwoPane>
  )
}
