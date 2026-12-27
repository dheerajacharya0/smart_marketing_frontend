/**
 * Waiting chats someone chose to leave ("Thanks!" needs no answer), kept in
 * this browser. Tied to the message it was about: the chat comes back as soon
 * as the customer writes again.
 */
const KEY = "home-cleared-chats"

export type ClearedChats = Record<string, number>

export function readCleared(): ClearedChats {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}")
    return value && typeof value === "object" && !Array.isArray(value) ? (value as ClearedChats) : {}
  } catch {
    return {}
  }
}

export function saveCleared(cleared: ClearedChats): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(cleared))
  } catch {
    // Storage refused: it stays cleared until the page is reloaded.
  }
}

export function isCleared(cleared: ClearedChats, chat: { id: string; lastAt: number }): boolean {
  return cleared[chat.id] === chat.lastAt
}
