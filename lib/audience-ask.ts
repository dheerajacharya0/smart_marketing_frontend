/**
 * Hands a description typed on one page to the audience builder on another.
 * Read once and cleared, so a refresh never spends a second AI draft, and kept
 * out of the URL because it can describe customers.
 */
const KEY = "audience-ask"

/** False when the browser refuses storage; the builder then opens empty. */
export function leaveAudienceAsk(text: string): boolean {
  try {
    sessionStorage.setItem(KEY, text)
    return true
  } catch {
    return false
  }
}

/** Whether one is waiting. Leaves it there. */
export function hasAudienceAsk(): boolean {
  try {
    return !!sessionStorage.getItem(KEY)
  } catch {
    return false
  }
}

export function takeAudienceAsk(): string | null {
  try {
    const text = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    return text
  } catch {
    return null
  }
}
