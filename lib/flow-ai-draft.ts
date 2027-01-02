import type { FlowDraft } from "@/services/api"

/**
 * Hands a chatbot the AI wrote to the builder on another page. Kept for this
 * tab until the chatbot is saved or thrown away, so a refresh doesn't spend
 * another AI draft. Out of the address bar: it holds the business's own words.
 */
export interface FlowAiDraft {
  /** New each time: the builder keys its unsaved copy on it. */
  id: string
  /** The number it was made for. Another number never opens it. */
  phoneNumberId: string
  flow: NonNullable<FlowDraft["flow"]>
  notes: string[]
}

const KEY = "flow-ai-draft"
/** Used when the browser refuses storage. */
let latest: FlowAiDraft | null = null

export function leaveFlowAiDraft(draft: Omit<FlowAiDraft, "id">): string {
  const id = `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  latest = { ...draft, id }
  try {
    sessionStorage.setItem(KEY, JSON.stringify(latest))
  } catch {
    // Storage is blocked or full: it still opens, but a refresh loses it.
  }
  return id
}

export function readFlowAiDraft(id: string | null, phoneNumberId: string): FlowAiDraft | null {
  if (!id) return null
  let draft = latest
  if (draft?.id !== id) {
    try {
      draft = JSON.parse(sessionStorage.getItem(KEY) ?? "null")
    } catch {
      draft = null
    }
  }
  return draft?.id === id && draft.phoneNumberId === phoneNumberId ? draft : null
}

export function forgetFlowAiDraft(): void {
  latest = null
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Storage is blocked: nothing was kept there either.
  }
}

const STEP = /(step ")([^"]+)(")/gi

/** A note in parts, so each step it names can be opened. */
export function noteParts(note: string, stepIds: ReadonlySet<string>): { text: string; stepId?: string }[] {
  const parts: { text: string; stepId?: string }[] = []
  let from = 0
  note.replace(STEP, (whole: string, _open, id: string, _close, at: number) => {
    if (!stepIds.has(id)) return whole
    if (at > from) parts.push({ text: note.slice(from, at) })
    parts.push({ text: whole, stepId: id })
    from = at + whole.length
    return whole
  })
  if (from < note.length) parts.push({ text: note.slice(from) })
  return parts
}

/** Keeps a note pointing at its step after the step gets another name. */
export function renameInNote(note: string, oldId: string, newId: string): string {
  return note.replace(STEP, (whole: string, open: string, id: string, close: string) => (id === oldId ? open + newId + close : whole))
}
