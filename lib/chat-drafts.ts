import { createDrafts } from "./drafts"

export type { Drafts } from "./drafts"

/** Replies someone started and didn't send, one per chat, as WhatsApp keeps them per phone. */
export const MAX_DRAFTS = 100

export const {
  subscribe: subscribeDrafts,
  read: readDrafts,
  save: saveDraft,
  clear: clearDrafts,
} = createDrafts("chat-drafts", MAX_DRAFTS)
