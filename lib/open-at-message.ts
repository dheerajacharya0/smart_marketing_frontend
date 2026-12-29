import { useSyncExternalStore } from "react"

/** A message someone picked in a list, to be shown when its chat opens. */
export interface MessageAsk {
  conversationId: string
  id: string
  receivedAt: string
}

let asked: MessageAsk | null = null
const listeners = new Set<() => void>()

/** Pass null once it has been shown. */
export function askForMessage(next: MessageAsk | null) {
  asked = next
  listeners.forEach((l) => l())
}

/** The message to show in this chat. Not in the URL: the same one can be picked twice. */
export function useMessageAsk(conversationId: string): MessageAsk | null {
  const ask = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => asked,
    () => null,
  )
  return ask?.conversationId === conversationId ? ask : null
}
