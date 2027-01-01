import type { DripEnrollment, DripSequence } from "@/services/api"

/** 'Gets the label "vip"': how someone joins. */
export function joinsWhen(drip: Pick<DripSequence, "triggerType" | "triggerTag">): string {
  return drip.triggerType === "tag" ? `Someone gets the label "${drip.triggerTag}"` : "You add people"
}

/** How many people wait for each message. A step index past the last message is left out. */
export function waitingAtSteps(enrollments: readonly Pick<DripEnrollment, "currentStepIndex" | "status">[], steps: number): number[] {
  const counts = Array.from({ length: steps }, () => 0)
  for (const e of enrollments) {
    if (e.status === "active" && e.currentStepIndex >= 0 && e.currentStepIndex < steps) counts[e.currentStepIndex]++
  }
  return counts
}

/** "Right away", "3 hours in", "Day 7": when a message goes out, counted from joining. */
export function whenLabel(hours: number): string {
  if (hours <= 0) return "Right away"
  if (hours < 24) return hours === 1 ? "1 hour in" : `${hours} hours in`
  const days = Math.floor(hours / 24)
  const rest = hours % 24
  return rest === 0 ? `Day ${days}` : `Day ${days}, ${rest} h`
}
