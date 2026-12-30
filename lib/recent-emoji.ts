/** The emoji last picked on this device, newest first. */
const KEY = "chat-recent-emoji"
const KEEP = 16

export function readRecentEmoji(): string[] {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]")
    return Array.isArray(kept) ? [...new Set(kept.filter((e): e is string => typeof e === "string" && !!e && e.length <= 32))].slice(0, KEEP) : []
  } catch {
    return []
  }
}

export function addRecentEmoji(emoji: string): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify([emoji, ...readRecentEmoji().filter((e) => e !== emoji)].slice(0, KEEP)))
  } catch {
    // Private mode, or full: nothing recent then.
  }
}
