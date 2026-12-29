import { MapPin, UserRound } from "lucide-react"

import type { MessageContact, MessageLocation } from "@/hooks/use-chat-messages"
import { mapUrl } from "@/lib/map-link"

export function LocationBubble({ location }: { location: MessageLocation }) {
  const { name, address, latitude, longitude } = location
  return (
    <a href={mapUrl(location)} target="_blank" rel="noopener noreferrer" className="focus-ring block w-64 max-w-full rounded-md">
      <span className="flex h-24 items-center justify-center rounded-md bg-foreground/5">
        <MapPin className="h-10 w-10 fill-primary/20 text-primary-emphasis" aria-hidden />
      </span>
      <span className="wa-text mt-1.5 block font-medium [overflow-wrap:anywhere]">{name || address || `${latitude}, ${longitude}`}</span>
      {name && address && <span className="block text-sm text-foreground-secondary [overflow-wrap:anywhere]">{address}</span>}
      <span className="mt-0.5 block text-sm font-medium text-primary-emphasis">Open in Google Maps</span>
    </a>
  )
}

export function ContactsBubble({ contacts }: { contacts: MessageContact[] }) {
  return (
    <ul className="w-64 max-w-full space-y-2">
      {contacts.map((contact, i) => (
        <li key={i} className="flex items-center gap-3">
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
        </li>
      ))}
    </ul>
  )
}
