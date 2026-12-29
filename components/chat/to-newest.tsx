import { useRef } from "react"
import { ChevronDown } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { ConversationMessage } from "@/hooks/use-chat-messages"
import { useAway, type Away } from "@/hooks/use-stick-to-bottom"

/** The arrow back down, with how many came in while the reader is up in the thread. */
export function ToNewest({
  away: store,
  onClick,
  messages,
}: {
  away: Away
  onClick: () => void
  messages: ConversationMessage[]
}) {
  const away = useAway(store)
  const newestSeen = useRef(0)
  if (!away) {
    newestSeen.current = messages.at(-1)?.timestamp.getTime() ?? 0
    return null
  }
  const below = messages.filter((m) => m.sender === "them" && m.timestamp.getTime() > newestSeen.current).length
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={onClick}
      aria-label={below ? `${below} new. Go to the newest message` : "Go to the newest message"}
      className="absolute bottom-3 right-4 z-10 h-11 w-11 rounded-full bg-card text-foreground-secondary shadow-md hover:bg-card"
    >
      <ChevronDown className="h-6 w-6" />
      {below > 0 && (
        <span aria-hidden className="absolute -top-1.5 right-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-emphasis px-1.5 text-xs font-semibold tabular-nums text-card">
          {below}
        </span>
      )}
    </Button>
  )
}
