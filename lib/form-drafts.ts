import { createDrafts } from "./drafts"

/** Templates, segments, rules, chatbots, follow-ups and forms someone started and didn't submit. */
export const formDrafts = createDrafts("form-drafts", 20)

export const templateDraftId = (wabaId: string, key = "new") => `template:${wabaId}:${key}`
export const segmentDraftId = (accountId: string, key = "new") => `segment:${accountId}:${key}`

/** These belong to one WhatsApp number, or for a form to its business account. */
const ownedDraftId = (kind: string) => (ownerId: string, key = "new") => `${kind}:${ownerId}:${key}`
export const ruleDraftId = ownedDraftId("rule")
export const flowDraftId = ownedDraftId("flow")
/** What someone asked the AI to build, until that chatbot is saved. */
export const flowAskDraftId = ownedDraftId("flow-ask")
export const dripDraftId = ownedDraftId("drip")
export const formDraftId = ownedDraftId("form")

export interface FormDraft<T> {
  value: T
  /** What it was started from, when that was more than a blank form. */
  from: string
  /** The form before anything was typed. */
  base: string
}

export function readFormDraft<T>(userId: string | undefined, id: string): FormDraft<T> | null {
  try {
    const draft = JSON.parse(formDrafts.read(userId)[id] ?? "null")
    return draft?.value && typeof draft.value === "object" ? draft : null
  } catch {
    return null
  }
}
