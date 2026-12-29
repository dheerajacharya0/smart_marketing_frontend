import { UserRound } from "lucide-react"

import { MapPicture } from "@/components/chat/map-view"
import type { MessageContact, MessageLocation } from "@/hooks/use-chat-messages"
import { mapUrl } from "@/lib/map-link"

export function LocationBubble({ location }: { location: MessageLocation }) {
  const { name, address, latitude, longitude } = location
  return (
    <a href={mapUrl(location)} target="_blank" rel="noopener noreferrer" className="focus-ring block w-64 max-w-full rounded-md">
      <MapPicture at={{ latitude: Number(latitude), longitude: Number(longitude) }} width={256} height={136} className="rounded-md" />
      {/* A spot without a name is only its map, as in WhatsApp. */}
      {name || address ? (
        <>
          <span className="wa-text mt-1.5 block font-medium text-primary-emphasis [overflow-wrap:anywhere]">{name || address}</span>
          {name && address && <span className="block text-sm text-foreground-secondary [overflow-wrap:anywhere]">{address}</span>}
        </>
      ) : null}
      <span className="sr-only">Location. Open in Google Maps</span>
    </a>
  )
}

export type ContactAction = "message" | "save"

export function ContactsBubble({ contacts, onContact }: { contacts: MessageContact[]; onContact?: (contact: MessageContact, action: ContactAction) => void }) {
  return (
    <ul className="w-64 max-w-full space-y-2">
      {contacts.map((contact, i) => (
        <li key={i}>
          <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-foreground/10">
            <UserRound className="h-6 w-6 text-foreground-secondary" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="wa-text block font-medium [overflow-wrap:anywhere]">{contact.name}</span>
            {contact.phones.map((phone) => (
              <a key={phone} href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="focus-ring block rounded text-sm tabular-nums text-primary-emphasis">
                {phone}
              </a>
            ))}
          </span>
          </div>
          {onContact && contact.waId && (
            <div className="mt-2 grid grid-cols-2 divide-x divide-border-subtle border-t border-border-subtle">
              {([["Message", "message"], ["Save contact", "save"]] as const).map(([label, action]) => (
                <button key={action} type="button" aria-label={`${label}: ${contact.name}`} onClick={() => onContact(contact, action)} className="focus-ring min-h-11 text-sm font-medium text-primary-emphasis">
                  {label}
                </button>
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
