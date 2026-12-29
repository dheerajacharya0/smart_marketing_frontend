import Link from "next/link"

import { ChatAvatar } from "@/components/chat/chat-row"
import { chatTime, searchSnippet } from "@/lib/chat-list"
import { readablePreview } from "@/lib/message-preview"
import { askForMessage } from "@/lib/open-at-message"
import type { MessageHit } from "@/services/api"

/** Messages found by a search, or starred. Each opens its chat at that message. */
export function MessageHits({
  hits,
  search = "",
  now,
  nameOf,
  onOpen,
}: {
  hits: (MessageHit & { type?: string | null })[]
  search?: string
  now: number
  nameOf: (conversationId: string) => string
  onOpen?: () => void
}) {
  return hits.map((hit) => {
    const { before, match, after } = searchSnippet(hit.text || readablePreview(`[${hit.type}]`), search)
    const name = nameOf(hit.conversationId)
    return (
      <Link
        key={hit.id}
        href={`/dashboard/chat/${hit.conversationId}`}
        onClick={(e) => {
          // Opening it in another tab leaves this one alone.
          if (e.metaKey || e.ctrlKey || e.shiftKey) return
          askForMessage(hit)
          onOpen?.()
        }}
        className="focus-ring flex items-center gap-3 px-3 hover:bg-accent"
      >
        <ChatAvatar name={name} />
        <span className="min-w-0 flex-1 border-b border-border-subtle py-3">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-base">{name}</span>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{chatTime(new Date(hit.receivedAt), now)}</span>
          </span>
          <span className="mt-0.5 block truncate text-sm text-foreground-secondary">
            {hit.direction === "outbound" && "You: "}
            {before}
            {match && <mark className="bg-transparent font-semibold text-primary-emphasis">{match}</mark>}
            {after}
          </span>
        </span>
      </Link>
    )
  })
}
