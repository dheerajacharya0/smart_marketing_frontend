import type { ReactNode } from "react"
import Link from "next/link"
import { ChatAvatar } from "@/components/chat/chat-row"
import { ConsentBadge } from "@/components/contacts/consent-badge"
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
