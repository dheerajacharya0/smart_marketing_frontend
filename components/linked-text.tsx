import { splitLinks } from "@/lib/links"

/**
 * WhatsApp's *bold*: on one line, no space just inside the asterisks, and
 * not in the middle of a word or a sum (2*3*4).
 */
const BOLD = /(?<![\p{L}\p{N}*])\*((?! )[^*\n]*[^*\s])\*(?![\p{L}\p{N}*])/gu

function withBold(text: string) {
  // split() with one group: every odd piece is what was between asterisks.
  return text.split(BOLD).map((piece, i) => (i % 2 ? <strong key={i}>{piece}</strong> : piece))
}

/** Message text as WhatsApp shows it: *bold*, and web links opening in a new tab. */
export function LinkedText({ text }: { text: string }) {
  return (
    <>
      {splitLinks(text).map((part, i) =>
        part.kind === "link" ? (
          <a
            key={i}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="break-all underline underline-offset-2"
          >
            {part.text}
          </a>
        ) : (
          <span key={i}>{withBold(part.text)}</span>
        )
      )}
    </>
  )
}
