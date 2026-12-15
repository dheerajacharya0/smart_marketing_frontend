import { ChatThreadSkeleton } from "@/components/chat/chat-thread-skeleton"

/**
 * The thread, not a page: shared with the page's own loading state so the
 * two loading steps look like one. See components/chat/chat-thread-skeleton.tsx.
 */
export default function Loading() {
  return <ChatThreadSkeleton />
}
