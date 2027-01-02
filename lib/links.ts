/**
 * Splits message text into plain parts and web links, so a link in a chat
 * bubble can be clicked the way WhatsApp makes it clickable on the phone.
 * Only http and https, and "www." as https: a "javascript:" or other
 * scheme stays plain text.
 */

export type TextPart = { kind: "text"; text: string } | { kind: "link"; text: string; href: string }

/** Takes in the character before a "www.": iPhones before iOS 16.4 can't look behind, and the whole page would fail. */
const LINK = /https?:\/\/[^\s<>"'`]+|(^|[^\w./@])www\.[^\s<>"'`]+/gi
/** What a sentence puts after a link: not part of it. */
const TRAILING = /[.,!?;:)\]'"*_।]+$/u
/** A "www." link needs a name after it, like www.example.com. */
const WWW_LINK = /^www\.[^.\s/]+\.[^.\s/]/i

function safeHref(candidate: string): string | null {
  try {
    const url = new URL(candidate)
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null
  } catch {
    return null
  }
}

/**
 * The link without the punctuation after it. A closing bracket stays when
 * the link opened it, as in https://en.wikipedia.org/wiki/Mount_Abu_(city).
 */
function trimEnd(candidate: string): string {
  let link = candidate.replace(TRAILING, "")
  while (candidate.length > link.length && candidate[link.length] === ")") {
    const open = link.split("(").length - 1
    const close = link.split(")").length - 1
    if (open <= close) break
    link = candidate.slice(0, link.length + 1)
  }
  return link
}

export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = []
  let last = 0
  for (const match of text.matchAll(LINK)) {
    const before = match[1]?.length ?? 0
    const start = (match.index ?? 0) + before
    const link = trimEnd(match[0].slice(before))
    const www = /^www\./i.test(link)
    if (www && !WWW_LINK.test(link)) continue
    const href = safeHref(www ? `https://${link}` : link)
    if (!href) continue
    if (start > last) parts.push({ kind: "text", text: text.slice(last, start) })
    parts.push({ kind: "link", text: link, href })
    last = start + link.length
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) })
  return parts
}
