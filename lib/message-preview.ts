import { withoutBold } from "@/lib/whatsapp-bold"

/** The backend's placeholder for a message without plain text, in words. */
const WORDS: Record<string, string> = {
  image: "Photo",
  video: "Video",
  audio: "Audio",
  voice: "Voice message",
  document: "Document",
  sticker: "Sticker",
  location: "Location",
  contacts: "Contact",
  reaction: "Reaction",
  reaction_removed: "Took back a reaction",
  order: "Order",
  interactive: "Reply to a menu",
  button: "Button reply",
  template: "Template",
  flow: "Form",
  revoke: "This message was deleted",
  edit: "Message edited",
  unsupported: "Message WhatsApp didn't share",
  errors: "Message WhatsApp didn't share",
  media_placeholder: "Photo, video or file",
}

/** The customer's reaction, shown in the list in place of our last message. */
export const isReactionPreview = (text: string | null | undefined) => /^\[reaction(_removed)?\]/.test(text ?? "")

/**
 * `[image] Lunch menu` becomes `Photo: Lunch menu`. Only the placeholders we
 * know: a customer may have typed anything else in brackets themselves.
 * A preview is one plain line, so *bold* loses its asterisks.
 */
export function readablePreview(text: string | null | undefined): string {
  const clean = withoutBold((text ?? "").trim())
  const match = /^\[([a-z_]+)\]\s*([\s\S]*)$/.exec(clean)
  const word = match && Object.hasOwn(WORDS, match[1]) ? WORDS[match[1]] : null
  if (!match || !word) return clean
  if (match[1] === "reaction" && match[2]) return `Reacted ${match[2]}`
  return match[2] ? `${word}: ${match[2]}` : word
}
