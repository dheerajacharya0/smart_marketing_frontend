"use client"

import { useSyncExternalStore } from "react"
import { readDrafts, subscribeDrafts, type Drafts } from "@/lib/chat-drafts"
import { getUserDataFromCookie } from "@/services/api"

const NONE: Drafts = {}

/** The signed-in user's unsent replies, by conversation. */
export function useChatDrafts(): Drafts {
  return useSyncExternalStore(
    subscribeDrafts,
    () => readDrafts(getUserDataFromCookie()?.id),
    () => NONE,
  )
}
