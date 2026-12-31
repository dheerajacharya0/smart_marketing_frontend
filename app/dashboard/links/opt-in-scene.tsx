import { SendHorizontal } from "lucide-react"
import { ChatAvatar } from "@/components/chat/chat-row"

/** What a person sees after tapping an opt-in link: your chat, the word typed, one tap to go. */
export function OptInScene({ name, number, word }: { name?: string | null; number: string; word: string }) {
  return (
    <div aria-hidden className="mx-auto w-full max-w-sm overflow-hidden rounded-lg border border-border-subtle">
      <div className="flex items-center gap-3 bg-card px-3 py-2">
        <ChatAvatar name={name || number} className="h-10 w-10" />
        <span className="min-w-0">
          <span className="block truncate font-medium">{name || number}</span>
          {name && <span className="block truncate text-[13px] text-foreground-secondary">{number}</span>}
        </span>
      </div>
      <div className="chat-thread-ground flex items-end gap-2 px-2 pb-2 pt-28">
        <span className="flex h-11 min-w-0 flex-1 items-center rounded-full bg-card px-4">{word}</span>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <SendHorizontal className="h-5 w-5" />
        </span>
      </div>
    </div>
  )
}
