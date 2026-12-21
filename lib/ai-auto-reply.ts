import { HOURS_WEEKDAYS, type WeeklyHours, type Weekday } from "@/services/api"

/** One row of the hours editor: a day is open for one stretch, or closed. */
export interface DayRow {
  day: Weekday
  open: boolean
  start: string
  end: string
}

export const DAY_LABELS: Record<Weekday, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
}

export const MAX_BUSINESS_INFO_CHARS = 8000

/** Zones offered in the picker; the saved zone is added when it's not here. */
export const COMMON_TIME_ZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Jakarta",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Los_Angeles",
  "Australia/Sydney",
]

/**
 * The editor shows one stretch a day. A day saved with more than one (only
 * possible through the API) shows from its first start to its last end, so
 * opening and saving never silently shortens the day.
 */
export function toDayRows(hours: WeeklyHours): DayRow[] {
  return HOURS_WEEKDAYS.map((day) => {
    const ranges = hours[day] ?? []
    if (ranges.length === 0) return { day, open: false, start: "09:00", end: "18:00" }
    return { day, open: true, start: ranges[0].start, end: ranges[ranges.length - 1].end }
  })
}

export function fromDayRows(rows: DayRow[]): WeeklyHours {
  const hours = {} as WeeklyHours
  for (const row of rows) {
    hours[row.day] = row.open ? [{ start: row.start, end: row.end }] : []
  }
  return hours
}

/** The first day whose times can't be saved, for an inline message; or null. */
export function hoursIssue(rows: DayRow[]): string | null {
  for (const row of rows) {
    if (!row.open) continue
    if (!/^\d{2}:\d{2}$/.test(row.start) || !/^\d{2}:\d{2}$/.test(row.end)) {
      return `${DAY_LABELS[row.day]}: enter an opening and a closing time`
    }
    if (row.end <= row.start) {
      return `${DAY_LABELS[row.day]}: closing time must be after opening time`
    }
  }
  return null
}

/** How long the AI stays out of a chat after handing it over (backend HANDOFF_QUIET_MS). */
export const AI_HANDOFF_PAUSE_MS = 24 * 60 * 60 * 1000

/**
 * When the AI's pause on a chat ends, or null if it isn't paused.
 *
 * `handoffs` are every handoff time we know of: the conversation row's
 * `aiHandoffAt`, and a realtime handoff that arrived after the row was loaded.
 * A handoff at or before `resumedAt` (this tab resumed the AI) doesn't count.
 */
export function aiPausedUntil(
  handoffs: Array<string | Date | null | undefined>,
  now: number,
  resumedAt?: number,
): Date | null {
  let latest = -Infinity
  for (const h of handoffs) {
    if (!h) continue
    const t = new Date(h).getTime()
    if (Number.isFinite(t) && t > latest) latest = t
  }
  if (!Number.isFinite(latest)) return null
  if (resumedAt !== undefined && latest <= resumedAt) return null
  const until = latest + AI_HANDOFF_PAUSE_MS
  return until > now ? new Date(until) : null
}

/**
 * The AI's summary for the paused-chat banner: from the handoff that just
 * arrived over the socket when it is at least as new as the chat's saved one,
 * else the saved one. Null when there is none.
 */
export function handoffSummaryFor(
  conversation: { aiHandoffAt?: string | null; aiHandoffSummary?: string | null } | null | undefined,
  live: { at: Date; summary: string | null } | null | undefined,
): string | null {
  const saved = conversation?.aiHandoffSummary?.trim() || null
  if (!live) return saved
  const savedAt = conversation?.aiHandoffAt ? new Date(conversation.aiHandoffAt).getTime() : NaN
  if (Number.isFinite(savedAt) && savedAt > live.at.getTime()) return saved
  return live.summary
}

/** The server's limits, for a backend too old to send them. */
export const KNOWLEDGE_DEFAULTS = { maxSources: 5, maxKnowledgeChars: 50_000, maxSourceChars: 20_000 }

/**
 * The backend takes PDFs up to this size, shrinks their photos and keeps the
 * result if it is 10 MB or less. Checked here first to skip the upload.
 */
export const MAX_PDF_BYTES = 50 * 1024 * 1024

/** Uploads above this are shrunk on the server, which takes a while. */
export const PDF_COMPRESS_ABOVE_BYTES = 1024 * 1024

/** "shop.example.com/menu" for "https://www.shop.example.com/menu/". */
export function displayAddress(address: string): string {
  try {
    const url = new URL(address)
    const path = url.pathname.replace(/\/+$/, "")
    return `${url.hostname.replace(/^www\./, "")}${path}${url.search}`
  } catch {
    return address
  }
}

/** "4 pages · 12,300 characters · read 16 Dec, 3:05 pm" */
export function describeSource(
  source: { kind: "website" | "pdf"; pages: number; chars: number; fetchedAt: string | null; photos?: number },
  timeZone?: string,
): string {
  const parts = [
    `${source.pages} ${source.pages === 1 ? "page" : "pages"}`,
    `${source.chars.toLocaleString("en-IN")} characters`,
  ]
  if (source.kind === "website" && source.photos !== undefined) {
    parts.push(`${source.photos} ${source.photos === 1 ? "photo" : "photos"}`)
  }
  if (source.kind === "website" && source.fetchedAt) {
    const at = new Date(source.fetchedAt)
    if (!Number.isNaN(at.getTime())) {
      parts.push(
        `read ${at.toLocaleString("en-IN", {
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
          ...(timeZone ? { timeZone } : {}),
        })}`,
      )
    }
  }
  return parts.join(" · ")
}

/** What the AI does inside business hours, for the select on the card. */
export function duringHoursLabel(minutes: number | null): string {
  if (minutes === null) return "Don't reply: my team answers"
  if (minutes === 0) return "Reply right away"
  return `Reply if no one answers in ${minutes} min`
}

/** The select's value for a wait: "off" for none, else the minutes. */
export function waitToValue(minutes: number | null): string {
  return minutes === null ? "off" : String(minutes)
}

export function valueToWait(value: string): number | null {
  // Number("") is 0: only digits count as a wait.
  return /^\d+$/.test(value) ? Number(value) : null
}
