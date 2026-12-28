/**
 * One date format for the whole product.
 *
 * Three coexisted: `toLocaleString()` with no options (`9/17/2026, 12:54:59 PM`
 * — seconds and all) on the campaign screens, `{ month: "short" }` on contacts
 * and segments, and a fourth variant inside `contact-consent.ts`. Nothing was
 * wrong with any one of them; having three is what made the product look
 * unfinished, because two timestamps a few pixels apart disagreed on shape.
 *
 * Locale stays `undefined` on purpose — field order is the viewer's business
 * ("17 Sep" or "Sep 17"), the *options* are ours. Seconds are never shown: a
 * campaign that started at 12:54:59 and finished at 12:55:00 reads as precision
 * nobody asked for, and the extra characters are what pushed the header line
 * into a run-on.
 */

const DATE: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  year: "numeric",
}

const TIME: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
}

function parse(iso: string | null | undefined): Date | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Placeholder for an absent date. Callers should not invent their own. */
export const NO_DATE = "-"

/** `17 Sep 2026`. */
export function formatDate(iso: string | null | undefined): string {
  const d = parse(iso)
  return d ? d.toLocaleDateString(undefined, DATE) : NO_DATE
}

/** `17 Sep 2026, 12:54 PM`. */
export function formatDateTime(iso: string | null | undefined): string {
  const d = parse(iso)
  return d ? d.toLocaleString(undefined, { ...DATE, ...TIME }) : NO_DATE
}

/** `17 Sep, 12:54 PM` for phone rows. The year shows only when it isn't this one. */
export function formatDateTimeShort(iso: string | null | undefined): string {
  const d = parse(iso)
  if (!d) return NO_DATE
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : DATE.year
  return d.toLocaleString(undefined, { ...DATE, ...TIME, year })
}

/** Under a customer's name: `Last message 10:42 PM`, with the day unless it's today. */
export function lastMessageLabel(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
  if (d.toDateString() === now.toDateString()) return `Last message ${time}`
  if (d.toDateString() === yesterday.toDateString()) return `Last message yesterday, ${time}`
  const year = d.getFullYear() === now.getFullYear() ? undefined : DATE.year
  return `Last message ${d.toLocaleDateString(undefined, { ...DATE, year })}`
}

/** `12:54 PM` — for a timestamp whose day is already established by context. */
export function formatTime(iso: string | null | undefined): string {
  const d = parse(iso)
  return d ? d.toLocaleTimeString(undefined, TIME) : NO_DATE
}
