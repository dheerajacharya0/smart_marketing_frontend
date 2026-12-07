import type { Contact } from "@/services/api"

/**
 * Contacts Meta can't deliver to (131026), mirroring the backend's
 * contacts/reachability.ts. After this many failures in a row, campaigns and
 * drips skip the contact until a message gets through, they write in, or
 * someone tries again. Replies in the inbox are never blocked.
 */
export const UNREACHABLE_AFTER = 2

export function isUnreachable(contact: Pick<Contact, "undeliverableCount">): boolean {
  return (contact.undeliverableCount ?? 0) >= UNREACHABLE_AFTER
}

/** One line on why, for a tooltip or under the badge. */
export function unreachableExplanation(contact: Pick<Contact, "undeliverableCount">): string {
  const n = Math.max(contact.undeliverableCount ?? 0, UNREACHABLE_AFTER)
  return (
    `Meta couldn't deliver the last ${n} messages to this number: it isn't on WhatsApp, ` +
    `has blocked you, or runs an old WhatsApp. Campaigns and drips skip it until a ` +
    `message gets through or they write to you.`
  )
}
