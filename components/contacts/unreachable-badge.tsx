import { PhoneOff } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { isUnreachable } from "@/lib/contact-reachability"
import type { Contact } from "@/services/api"

/** "Not reachable" when Meta couldn't deliver the last messages; nothing otherwise. */
export function UnreachableBadge({ contact }: { contact: Pick<Contact, "undeliverableCount"> }) {
  if (!isUnreachable(contact)) return null
  return (
    <Badge variant="outline" className="whitespace-nowrap border-destructive/40 text-destructive">
      <PhoneOff className="mr-1 h-3 w-3" aria-hidden />
      Not reachable
    </Badge>
  )
}
