import { HOURS_WEEKDAYS, type AiAutoReplySettings, type Weekday, type WeeklyHours } from "@/services/api"

/** Who has the next word in a chat. Null when nobody in particular does. */
export type Answering =
  | { by: "you"; canHandBack: boolean }
  | { by: "teammate"; name: string }
  /** `waitMinutes`: during business hours it lets the team go first. */
  | { by: "ai"; waitMinutes: number | null }

type AiState = Pick<
  AiAutoReplySettings,
  "enabled" | "planAllows" | "hours" | "timeZone" | "duringHoursWaitMinutes" | "usage"
>

/** Switched on, allowed by the plan, and with messages left this month. */
export function aiCanAnswer(ai: AiState | null | undefined): boolean {
  if (!ai?.enabled || !ai.planAllows) return false
  const usage = ai.usage
  return !(usage && usage.limit !== null && usage.used >= usage.limit)
}

/** Whether `now` is inside the business hours, on the business's own clock. */
export function isOpenAt(hours: WeeklyHours, timeZone: string, now: number): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ""
  const day = get("weekday").toLowerCase() as Weekday
  if (!HOURS_WEEKDAYS.includes(day)) return false
  const clock = `${get("hour")}:${get("minute")}`
  return (hours[day] ?? []).some((r) => clock >= r.start && clock < r.end)
}

export function whoAnswers({
  ai,
  aiPaused,
  assigneeId,
  assigneeName,
  currentUserId,
  windowClosed = false,
  now,
}: {
  /** Null when this person may not read the AI settings. */
  ai: AiState | null | undefined
  aiPaused: boolean
  assigneeId: string | null
  assigneeName: string | null
  currentUserId: string | null
  /** Past the 24 hours only a template can be sent, and the AI sends none. */
  windowClosed?: boolean
  now: number
}): Answering | null {
  const aiOn = aiCanAnswer(ai)
  if (assigneeId) {
    // The AI stays out of a chat that belongs to someone.
    return assigneeId === currentUserId
      ? { by: "you", canHandBack: aiOn }
      : { by: "teammate", name: assigneeName || "A teammate" }
  }
  if (!ai || !aiOn || aiPaused || windowClosed) return null
  if (!isOpenAt(ai.hours, ai.timeZone, now)) return { by: "ai", waitMinutes: null }
  const wait = ai.duringHoursWaitMinutes ?? null
  if (wait === null) return null
  return { by: "ai", waitMinutes: wait > 0 ? wait : null }
}
