import { CornerDownRight, UserCheck } from "lucide-react"

import { flowOutline, type OutlineStep } from "@/lib/flow-outline"
import { cn } from "@/lib/utils"
import type { Flow } from "@/services/api"

/** How much of the conversation is played before "and N more steps". */
const PLAYED = 3

/**
 * The start of a chatbot's conversation as the customer sees it on WhatsApp:
 * what they write, what comes back, and the first way it can go on.
 */
export function ChatScene({ flow }: { flow: Flow }) {
  const steps = flowOutline(flow.definition)
  const played = opening(steps)
  const left = steps.length - played.length
  const keywords = flow.triggerKeywords ?? []

  return (
    <div className={cn("relative flex h-full flex-col gap-2 overflow-hidden rounded-xl bg-muted p-4 sm:p-5", !flow.isActive && "opacity-60")}>
      <span aria-hidden className="doodle-wallpaper pointer-events-none absolute inset-0" />
      <p className="chat-bubble chat-bubble-in chat-bubble-tail text-sm">
        {flow.triggerMatchType === "any" ? (
          "Any message at all"
        ) : (
          <>
            {keywords.map((word, i) => (
              <span key={word}>
                {i > 0 && <span className="text-foreground-secondary"> or </span>}
                <span className="font-semibold">{word}</span>
              </span>
            ))}
            {flow.triggerMatchType === "contains" && <span className="text-foreground-secondary"> somewhere in it</span>}
          </>
        )}
      </p>

      {played.map(({ step, tapped }) => (
        <div key={step.id} className="contents">
          {tapped && <p className="chat-bubble chat-bubble-in chat-bubble-tail text-sm font-medium">{tapped}</p>}
          <Said step={step} />
        </div>
      ))}

      <p className="relative mt-auto flex items-center gap-2 pt-2 text-sm text-foreground-secondary">
        <CornerDownRight aria-hidden className="h-4 w-4 shrink-0" />
        {steps.length === 0
          ? "No steps yet"
          : left > 0
            ? `and ${left} more ${left === 1 ? "step" : "steps"}`
            : `${steps.length} ${steps.length === 1 ? "step" : "steps"} in all`}
      </p>
    </div>
  )
}

function Said({ step }: { step: OutlineStep }) {
  const buttons = step.type === "buttons" ? step.exits.map((e) => tappedText(e.label)).filter((t): t is string => t !== null) : []
  if (step.type === "handoff") {
    return (
      <>
        {step.text && <p className="chat-bubble chat-bubble-out chat-bubble-tail line-clamp-3 whitespace-pre-wrap text-sm">{step.text}</p>}
        <p className="relative flex items-center gap-1.5 self-center rounded-full bg-surface-2 px-3 py-1 text-xs shadow-xs">
          <UserCheck aria-hidden className="h-3.5 w-3.5 text-success" /> Your team takes over
        </p>
      </>
    )
  }
  return (
    <div className="relative ml-auto flex max-w-[88%] flex-col items-stretch gap-1">
      <p className="chat-bubble chat-bubble-out chat-bubble-tail line-clamp-4 !max-w-full whitespace-pre-wrap text-sm">{step.text ?? step.title}</p>
      {buttons.length > 0 && (
        <span className="flex flex-wrap gap-1">
          {buttons.map((b, i) => (
            <span key={i} className="flex-1 whitespace-nowrap rounded-lg bg-surface-2 px-3 py-2 text-center text-sm font-medium text-primary-emphasis shadow-xs">
              {b}
            </span>
          ))}
        </span>
      )}
    </div>
  )
}

/** `Taps "Buy"` is what the customer's own bubble says as "Buy". */
const tappedText = (label: string | null) => label?.match(/^Taps "(.*)"$/)?.[1] ?? null

/** The first steps along the first way through, with what the customer tapped to get to each. */
function opening(steps: OutlineStep[]): { step: OutlineStep; tapped: string | null }[] {
  const played: { step: OutlineStep; tapped: string | null }[] = []
  let next: number | null = steps.length > 0 ? 1 : null
  let tapped: string | null = null
  while (next !== null && played.length < PLAYED) {
    const step: OutlineStep | undefined = steps[next - 1]
    if (!step || played.some((p) => p.step.id === step.id)) break
    played.push({ step, tapped })
    tapped = tappedText(step.exits[0]?.label ?? null)
    next = step.exits[0]?.to ?? null
  }
  return played
}
