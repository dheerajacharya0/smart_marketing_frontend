/**
 * Helpers for putting an AI-suggested reply into the chat composer.
 *
 * The composer is a single-line `<input>`, which silently strips line breaks
 * from what it shows while React state keeps them: a two-line draft would
 * display as "Thanks!Your order" yet send with the break. Joining the lines
 * with a space up front keeps what is shown and what is sent the same.
 */
export function toComposerText(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ")
}

/**
 * Where the first `[placeholder]` is (brackets included), so the composer
 * can select it and the agent's typing replaces it. Null when there is none.
 */
export function firstPlaceholder(text: string): { start: number; end: number } | null {
  const match = /\[[^\[\]\n]{1,40}\]/.exec(text)
  return match ? { start: match.index, end: match.index + match[0].length } : null
}
