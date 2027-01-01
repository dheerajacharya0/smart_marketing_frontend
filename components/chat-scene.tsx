"use client"

import type { ComponentType, ReactNode } from "react"
import { Reply } from "lucide-react"
import { TemplateBubble } from "@/components/templates/template-bubble"
import { getTemplateParamGroups } from "@/lib/whatsapp-template"
import { cn } from "@/lib/utils"
import type { WhatsappTemplate } from "@/services/api"

/** What an automation does, played as the chat a customer would have. */
export function ChatScene({ label, off, children }: { label: string; off?: boolean; children: ReactNode }) {
  return (
    <section aria-label={label} className="chat-thread-ground px-4 py-6 sm:px-6">
      <div className={cn("mx-auto flex max-w-3xl flex-col gap-2 px-2", off && "opacity-60")}>{children}</div>
    </section>
  )
}

/** Something that happens without a message, as WhatsApp notes "Ravi was added". */
export function SceneNote({ icon: Icon, children }: { icon?: ComponentType<{ className?: string }>; children: ReactNode }) {
  return (
    <p className="chat-day-chip my-1 flex max-w-full items-start gap-1.5 self-center rounded-lg px-3 py-1.5 text-[13px] leading-5 text-foreground-secondary shadow-xs">
      {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
      <span className="min-w-0 break-words">{children}</span>
    </p>
  )
}

/** What the customer writes. */
export function SceneIn({ children }: { children: ReactNode }) {
  return <p className="chat-bubble chat-bubble-in chat-bubble-tail wa-text">{children}</p>
}

/** What goes back to them. */
export function SceneOut({ buttons = [], children }: { buttons?: string[]; children: ReactNode }) {
  return (
    <div className="chat-bubble chat-bubble-out chat-bubble-tail wa-text">
      <p className="whitespace-pre-wrap break-words">{children}</p>
      {buttons.length > 0 && (
        <ul className="-mx-2 mt-1.5 border-t border-foreground/10">
          {buttons.map((b, i) => (
            <li
              key={i}
              className="flex items-center justify-center gap-2 border-foreground/10 px-3 pt-2 font-medium text-primary-emphasis [&:not(:last-child)]:border-b [&:not(:last-child)]:pb-2"
            >
              <Reply className="h-4 w-4 shrink-0" aria-hidden /> <span className="min-w-0 truncate">{b}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** A template that goes back, with the values it is sent with. */
export function SceneTemplate({
  name,
  language,
  templates,
  parameters,
  headerText,
}: {
  name: string
  language?: string
  /** Undefined until they are read. */
  templates: readonly WhatsappTemplate[] | undefined
  parameters?: readonly string[]
  headerText?: string
}) {
  const named = templates?.filter((t) => t.name === name) ?? []
  const template = named.find((t) => t.language === language) ?? named[0]
  const tokens = (type: "header" | "body") =>
    (template ? getTemplateParamGroups(template) : []).find((g) => g.type === type)?.tokens ?? []
  return (
    <TemplateBubble
      components={template?.components ?? []}
      headerValues={Object.fromEntries(tokens("header").map((t) => [t, headerText ?? ""]))}
      bodyValues={Object.fromEntries(tokens("body").map((t, i) => [t, parameters?.[i] ?? ""]))}
      missing={`Template: ${name}`}
    />
  )
}

/** Any of these words, as the customer may write them. */
export function SceneWords({ words, anywhere }: { words: readonly string[]; anywhere?: boolean }) {
  return (
    <>
      {anywhere && "… "}
      {words.map((word, i) => (
        <span key={i}>
          {i > 0 && <span className="text-foreground-secondary"> or </span>}
          <span className="font-semibold">{word}</span>
        </span>
      ))}
      {anywhere && " …"}
    </>
  )
}
