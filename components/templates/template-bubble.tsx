import type { ReactNode } from "react"
import { ExternalLink, FileText, Image as ImageIcon, PhoneCall, Reply, Video } from "lucide-react"
import { LinesSkeleton } from "@/components/ui/skeleton"
import { splitTemplateText, templateHeaderMediaFormat, type TemplateComponent } from "@/lib/whatsapp-template"

const MEDIA = {
  image: { icon: ImageIcon, label: "Photo" },
  video: { icon: Video, label: "Video" },
  document: { icon: FileText, label: "Document" },
} as const

/** A blank that differs per person, shown as what goes there: `{{name|friend}}` is "name". */
function Blank({ token }: { token: string }) {
  const name = token.split("|")[0].replace(/^attributes?\./, "").replace(/_/g, " ").trim()
  // A numbered blank with nothing on record for it: its number would say nothing.
  return <span className="rounded bg-foreground/10 px-1">{/^\d+$/.test(name) ? "…" : name}</span>
}

function Filled({ text, values }: { text: string; values: Record<string, string> }) {
  return (
    <>
      {splitTemplateText(text, values).map((part, i) =>
        part.kind === "text" ? (
          <span key={i}>{part.text}</span>
        ) : part.value ? (
          // The value may itself say "their name here".
          <span key={i}>
            {splitTemplateText(part.value).map((v, j) => (v.kind === "text" ? v.text : <Blank key={j} token={v.token} />))}
          </span>
        ) : (
          <Blank key={i} token={part.token} />
        ),
      )}
    </>
  )
}

/** A template as the customer gets it: header, words, footer and buttons in one sent bubble. */
export function TemplateBubble({
  components,
  headerValues = {},
  bodyValues = {},
  loading,
  missing,
  foot,
}: {
  components: readonly TemplateComponent[]
  headerValues?: Record<string, string>
  bodyValues?: Record<string, string>
  loading?: boolean
  /** Said when there are no words to show. */
  missing: ReactNode
  /** Its time and ticks, once it is a message that was sent. */
  foot?: ReactNode
}) {
  const header = components.find((c) => c.type === "HEADER")
  const body = components.find((c) => c.type === "BODY")
  const footer = components.find((c) => c.type === "FOOTER")
  const buttons = components.find((c) => c.type === "BUTTONS")?.buttons ?? []
  const format = templateHeaderMediaFormat({ components: [...components] })
  const media = format ? MEDIA[format] : null

  return (
    <div className="chat-bubble chat-bubble-out chat-bubble-tail relative min-w-40">
      {loading ? (
        <LinesSkeleton label="Loading the message" className="w-56 max-w-full" />
      ) : !body?.text ? (
        <p className="wa-text text-foreground-secondary">{missing}</p>
      ) : (
        <>
          {media && (
            <div className="mb-1.5 flex h-28 w-64 max-w-full items-center justify-center gap-2 rounded-md bg-foreground/10 text-sm text-foreground-secondary">
              <media.icon className="h-5 w-5" aria-hidden /> {media.label}
            </div>
          )}
          {header?.text && (
            <p className="wa-text whitespace-pre-wrap break-words font-semibold">
              <Filled text={header.text} values={headerValues} />
            </p>
          )}
          <p className="wa-text whitespace-pre-wrap break-words">
            <Filled text={body.text} values={bodyValues} />
          </p>
          {footer?.text && <p className="mt-1 break-words text-[13px] text-foreground-secondary">{footer.text}</p>}
        </>
      )}
      {foot && <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] leading-4 text-foreground-secondary">{foot}</p>}
      {buttons.length > 0 && (
        <ul className="-mx-2 mt-1.5 border-t border-foreground/10">
          {buttons.map((b, i) => {
            const Icon = b.type === "URL" ? ExternalLink : b.type === "PHONE_NUMBER" ? PhoneCall : Reply
            return (
              <li
                key={i}
                className="wa-text flex items-center justify-center gap-2 border-foreground/10 px-3 pt-2.5 font-medium text-primary-emphasis [&:not(:last-child)]:border-b [&:not(:last-child)]:pb-2.5"
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">{b.text}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
