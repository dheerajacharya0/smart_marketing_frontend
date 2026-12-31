/**
 * Text someone started and didn't send, kept in this browser. Stored with whose
 * it is: on a shared computer the next person to sign in must not see it.
 */
export type Drafts = Readonly<Record<string, string>>
const NONE: Drafts = {}

/** One kind of draft, under its own key. The least recently written go first past `max`. */
export function createDrafts(key: string, max: number) {
  const listeners = new Set<() => void>()
  let cache: { raw: string | null; userId: string; drafts: Drafts } | null = null

  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener)
    window.addEventListener("storage", listener)
    return () => {
      listeners.delete(listener)
      window.removeEventListener("storage", listener)
    }
  }

  /** The same object until something changes, so React can compare it. */
  const read = (userId: string | undefined): Drafts => {
    if (!userId) return NONE
    let raw: string | null = null
    try {
      raw = window.localStorage.getItem(key)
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
  const save = (userId: string | undefined, id: string, text: string): void => {
    if (!userId) return
    const { [id]: before, ...others } = read(userId)
    const kept = text.trim() ? text : undefined
    if (before === kept) return
    const entries = Object.entries(others)
    if (kept !== undefined) entries.push([id, kept])
    try {
      window.localStorage.setItem(key, JSON.stringify({ userId, drafts: Object.fromEntries(entries.slice(-max)) }))
    } catch {
      // Storage is full or blocked: the text is still on the screen.
    }
    listeners.forEach((listener) => listener())
  }

  const clear = (): void => {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Storage is blocked: nothing was saved either.
    }
    listeners.forEach((listener) => listener())
  }

  return { subscribe, read, save, clear }
}
