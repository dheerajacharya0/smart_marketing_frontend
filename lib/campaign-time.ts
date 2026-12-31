import { chatTime } from "@/lib/chat-list"

/** When a campaign went out, as a chat shows its time; or when it will. */
export function campaignTime(iso: string, now: number): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const today = new Date(now)
  const daysAhead = Math.round(
    (new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() -
      new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) /
      86_400_000,
  )
  if (daysAhead <= 0) return chatTime(date, now)
  if (daysAhead === 1) return "Tomorrow"
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() !== today.getFullYear() && { year: "numeric" }),
  })
}
