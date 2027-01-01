import type { Flow, FlowConditionBranch, FlowDefinition, FlowNode } from "@/services/api"

/** One step of a chatbot, numbered in the order a customer can reach it. */
export interface OutlineStep {
  id: string
  number: number
  type: FlowNode["type"]
  title: string
  text: string | null
  /** Where it goes: `label` is what the customer does, `to` the step's number. Null `to` ends the chat. */
  exits: { label: string | null; to: number | null }[]
}

const TITLES: Record<FlowNode["type"], string> = {
  message: "Sends a message",
  buttons: "Shows buttons",
  question: "Asks a question",
  condition: "Checks an answer",
  delay: "Waits",
  handoff: "Passes the chat to your team",
  end: "Ends",
}

const OPERATORS: Record<FlowConditionBranch["operator"], string> = {
  equals: "is",
  not_equals: "is not",
  contains: "contains",
  not_contains: "doesn't contain",
  starts_with: "starts with",
  ends_with: "ends with",
  is_set: "is given",
  is_empty: "is empty",
  gt: "is more than",
  gte: "is at least",
  lt: "is less than",
  lte: "is at most",
}

function exitsOf(node: FlowNode): { label: string | null; next?: string }[] {
  switch (node.type) {
    case "message":
    case "question":
      return [{ label: null, next: node.next }]
    case "delay":
      return [{ label: null, next: node.next }]
    case "buttons":
      return [
        ...node.buttons.map((b) => ({ label: `Taps "${b.title}"`, next: b.next })),
        ...(node.fallbackNext ? [{ label: "Writes something else", next: node.fallbackNext }] : []),
      ]
    case "condition":
      return [
        ...node.branches.map((b) => ({ label: [b.variable, OPERATORS[b.operator], b.value].filter(Boolean).join(" "), next: b.next })),
        { label: "Anything else", next: node.defaultNext },
      ]
    default:
      return []
  }
}

function textOf(node: FlowNode): string | null {
  if (node.type === "delay") return node.minutes === 1 ? "1 minute" : `${node.minutes} minutes`
  return "text" in node ? node.text || null : null
}

/** "Someone writes hours or open" */
export function startsWhen(flow: Pick<Flow, "triggerMatchType" | "triggerKeywords">): string {
  if (flow.triggerMatchType === "any") return "Someone writes anything"
  return `Someone writes ${flow.triggerMatchType === "exact" ? "only " : ""}${(flow.triggerKeywords ?? []).join(" or ")}`
}

/** `Taps "Buy"` is what the customer's own bubble says as "Buy". */
const tappedText = (label: string | null) => label?.match(/^Taps "(.*)"$/)?.[1] ?? null

/** What the buttons under a step say. */
export function buttonsOf(step: OutlineStep): string[] {
  return step.type === "buttons" ? step.exits.map((e) => tappedText(e.label)).filter((t): t is string => t !== null) : []
}

/** The first steps along the first way through, with what the customer tapped to get to each. */
export function flowOpening(steps: OutlineStep[], most: number): { step: OutlineStep; tapped: string | null }[] {
  const played: { step: OutlineStep; tapped: string | null }[] = []
  let next: number | null = steps.length > 0 ? 1 : null
  let tapped: string | null = null
  while (next !== null && played.length < most) {
    const step: OutlineStep | undefined = steps[next - 1]
    if (!step || played.some((p) => p.step.id === step.id)) break
    played.push({ step, tapped })
    tapped = tappedText(step.exits[0]?.label ?? null)
    next = step.exits[0]?.to ?? null
  }
  return played
}

/** The steps a customer can reach, from the first one. Unreachable steps are left out; loops are fine. */
export function flowOutline(definition: FlowDefinition | null | undefined): OutlineStep[] {
  const byId = new Map((definition?.nodes ?? []).map((n) => [n.id, n]))
  const order: FlowNode[] = []
  const queue = definition ? [definition.entryNodeId] : []
  const seen = new Set<string>()
  while (queue.length > 0) {
    const id = queue.shift() as string
    const node = byId.get(id)
    if (!node || seen.has(id)) continue
    seen.add(id)
    order.push(node)
    for (const exit of exitsOf(node)) if (exit.next) queue.push(exit.next)
  }
  const number = new Map(order.map((n, i) => [n.id, i + 1]))
  return order.map((node) => ({
    id: node.id,
    number: number.get(node.id) as number,
    type: node.type,
    title: TITLES[node.type] ?? node.type,
    text: textOf(node),
    exits: exitsOf(node).map((e) => ({ label: e.label, to: e.next ? (number.get(e.next) ?? null) : null })),
  }))
}
