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
