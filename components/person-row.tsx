import type { ReactNode } from "react"
import Link from "next/link"
import { ChatAvatar } from "@/components/chat/chat-row"
import { ConsentBadge } from "@/components/contacts/consent-badge"
import { chatTime } from "@/lib/chat-list"
import { contactLabel, realName } from "@/lib/contact-name"
import type { Contact } from "@/services/api"

/** One customer among others, as WhatsApp lists the people in a group. */
export function PersonRow({ contact, href, action }: { contact: Contact; href?: string; action?: ReactNode }) {
  const name = contactLabel(contact.name, contact.waId)
  // An unnamed customer's title is already the number.
  const line = [realName(contact.name) && `+${contact.waId}`, ...(contact.tags ?? [])].filter(Boolean).join(", ")
  return (
    <li className="flex items-center gap-3 py-2.5">
      <ChatAvatar name={name} className="h-10 w-10" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-base">
          {href ? (
            <Link href={href} className="focus-ring rounded-sm hover:underline">
              {name}
            </Link>
          ) : (
            name
          )}
        </p>
        {line && <p className="truncate text-sm text-foreground-secondary">{line}</p>}
      </div>
      <ConsentBadge contact={contact} />
      {action}
    </li>
  )
}

/** Someone in a chatbot, a series or a form, known by number alone: where they are, and what they did. */
export function NumberRow({
  waId,
  chatId,
  at,
  line,
  action,
  children,
}: {
  waId: string
  /** Their chat, when there is one. */
  chatId?: string | null
  at?: string | null
  line: ReactNode
  action?: ReactNode
  children?: ReactNode
}) {
  const name = `+${waId}`
  return (
    <li className="flex gap-3">
      <ChatAvatar name={name} className="mt-3 h-10 w-10" />
      <div className="min-w-0 flex-1 border-b border-border-subtle py-3">
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate text-base tabular-nums">
            {chatId ? (
              <Link href={`/dashboard/chat/${chatId}`} className="focus-ring rounded-sm hover:underline">
                {name}
              </Link>
            ) : (
              name
            )}
          </p>
          {at && <span className="shrink-0 text-xs tabular-nums text-foreground-secondary">{chatTime(new Date(at), Date.now())}</span>}
        </div>
        <div className="mt-0.5 break-words text-sm text-foreground-secondary">{line}</div>
        {children}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </li>
  )
}

/** What someone answered, question by question. */
export function Answers({ of }: { of: Record<string, unknown> | null | undefined }) {
  const entries = Object.entries(of ?? {})
  if (entries.length === 0) return null
  return (
    <dl className="mt-1.5 space-y-0.5 text-sm">
      {entries.map(([key, value]) => (
        <div key={key} className="break-words">
          <dt className="inline text-foreground-secondary">{key}: </dt>
          <dd className="inline">{value === null || value === "" ? "no answer" : typeof value === "object" ? JSON.stringify(value) : String(value)}</dd>
        </div>
      ))}
    </dl>
  )
}
