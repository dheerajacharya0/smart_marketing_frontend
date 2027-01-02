/**
 * WhatsApp's *bold*: on one line, no space just inside the asterisks, and
 * not in the middle of a word or a sum (2*3*4).
 */
const BOLD = /(?<![\p{L}\p{N}*])\*(?!\s)([^*\n]*[^*\s])\*(?![\p{L}\p{N}*])/gu

/** Text in pieces: every odd one was between asterisks, and is bold. */
export const splitBold = (text: string): string[] => text.split(BOLD)

/** The words alone, for a one-line preview that can't show bold. */
export const withoutBold = (text: string): string => text.replace(BOLD, "$1")
