"use client"

import { Tags } from "lucide-react"
import { useConversationAiTags } from "@/hooks/use-queries"
import { timeAgo } from "@/lib/ai-tags"

/** Tags shown before "and N more". */
const SHOWN = 3

/**
 * "AI tagged: complaint · 2 min ago" under the chat header, so the team can
 * see why a "tag added" automation ran. Nothing when the AI hasn't tagged
 * this chat, and nothing on an error (an older backend has no such route).
 */
export function AiTagsNote({ conversationId, accountId }: { conversationId: string; accountId: string }) {
  const { data } = useConversationAiTags(accountId, conversationId)
  if (!data?.length) return null
  const shown = data.slice(0, SHOWN)
  const more = data.length - shown.length
  return (
    <p
      className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 border-b px-4 py-1.5 text-xs text-muted-foreground"
      data-testid="ai-tags-note"
    >
      <Tags className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>AI tagged:</span>
      {shown.map((t, i) => (
        <span key={`${t.tag}-${t.createdAt}`}>
          <span className="font-medium text-foreground">{t.tag}</span> · {timeAgo(t.createdAt)}
          {i < shown.length - 1 ? "," : ""}
        </span>
      ))}
      {more > 0 && <span>and {more} more</span>}
    </p>
  )
}
