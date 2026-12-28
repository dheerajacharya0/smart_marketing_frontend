/**
 * Replies someone started and didn't send, kept in this browser per chat, as
 * WhatsApp keeps them per phone. Stored with whose they are: on a shared
 * computer the next person to sign in must not see them.
 */
const KEY = "chat-drafts"
/** The least recently written go first. */
export const MAX_DRAFTS = 100

export type Drafts = Readonly<Record<string, string>>
const NONE: Drafts = {}

const listeners = new Set<() => void>()
let cache: { raw: string | null; userId: string; drafts: Drafts } | null = null

export function subscribeDrafts(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener("storage", listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", listener)
  }
}

/** The same object until something changes, so React can compare it. */
export function readDrafts(userId: string | undefined): Drafts {
  if (!userId) return NONE
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(KEY)
  } catch {
    // Storage is blocked: no drafts.
  }
  if (cache && cache.raw === raw && cache.userId === userId) return cache.drafts
  let drafts = NONE
  try {
    const saved = raw ? JSON.parse(raw) : null
    if (saved?.userId === userId && saved.drafts && typeof saved.drafts === "object") drafts = saved.drafts
  } catch {
    // Not ours, or cut short: start again.
  }
  cache = { raw, userId, drafts }
  return drafts
}

/** Blank text forgets the draft. */
export function saveDraft(userId: string | undefined, conversationId: string, text: string): void {
  if (!userId) return
  const { [conversationId]: before, ...others } = readDrafts(userId)
  const kept = text.trim() ? text : undefined
  if (before === kept) return
  const entries = Object.entries(others)
  if (kept !== undefined) entries.push([conversationId, kept])
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ userId, drafts: Object.fromEntries(entries.slice(-MAX_DRAFTS)) }))
  } catch {
    // Storage is full or blocked: the text is still in the box.
  }
  listeners.forEach((listener) => listener())
}

export function clearDrafts(): void {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    // Storage is blocked: nothing was saved either.
  }
  listeners.forEach((listener) => listener())
}
