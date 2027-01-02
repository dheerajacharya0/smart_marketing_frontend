/**
 * WhatsApp's *bold*: on one line, no space just inside the asterisks, and
 * not in the middle of a word or a sum (2*3*4). The character before is taken
 * in too: iPhones before iOS 16.4 can't look behind, and the whole page would fail.
 */
const BOLD = /(^|[^\p{L}\p{N}*])\*(?!\s)([^*\n]*[^*\s])\*(?![\p{L}\p{N}*])/gu

/** Text in pieces: every odd one was between asterisks, and is bold. */
export function splitBold(text: string): string[] {
  // In threes: the text, the character before the asterisk, the bold words.
  const found = text.split(BOLD)
  const pieces: string[] = []
  for (let i = 0; i < found.length; i += 3) {
    pieces.push(found[i] + (found[i + 1] ?? ""))
    if (i + 2 < found.length) pieces.push(found[i + 2])
  }
  return pieces
}

/** The words alone, for a one-line preview that can't show bold. */
export const withoutBold = (text: string): string => text.replace(BOLD, "$1$2")
