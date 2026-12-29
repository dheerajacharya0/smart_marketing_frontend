"use client"

import { useMemo, useRef } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import toast from "react-hot-toast"
import { queryKeys } from "@/hooks/use-queries"
import { patchConversation, publishConversationUpdate, type Conversation } from "@/hooks/use-whatsapp-conversations"
import { getErrorMessage } from "@/lib/errors"
import {
  assignConversation,
  markChatConversationRead,
  unassignConversation,
  updateChatSettings,
  type MuteFor,
} from "@/services/api"

const HOUR = 3_600_000
const MUTE_MS: Record<Exclude<MuteFor, "off">, number> = { "8h": 8 * HOUR, "1w": 168 * HOUR, always: Infinity }

/** As the server works it out, so the list shows it before the answer comes. */
function mutedUntil(mute: MuteFor): string | null {
  if (mute === "off") return null
  const until = Date.now() + MUTE_MS[mute]
  return Number.isFinite(until) ? new Date(until).toISOString() : "9999-12-31T00:00:00.000Z"
}

/**
 * What can be done to a chat from the list. Pin, archive, mute and the unread
 * mark show at once and are put back if the server refuses.
 */
export function useChatActions(accountId: string | null, currentUserId: string | null) {
  const queryClient = useQueryClient()
  const router = useRouter()
  const pathname = usePathname()
  // One request per chat at a time: "archive" and a quick "undo" must reach the
  // server in that order.
  const queues = useRef(new Map<string, Promise<unknown>>())

  // The same object until one of these changes, so the rows needn't be redrawn.
  return useMemo(() => {
    const save = (
      chat: Conversation,
      changes: Partial<Conversation>,
      request: (accountId: string) => Promise<unknown>,
      failed: string,
    ) => {
      if (!accountId) return
      const before = Object.fromEntries(
        Object.keys(changes).map((key) => [key, chat[key as keyof Conversation]]),
      ) as Partial<Conversation>
      patchConversation(chat.id, changes)
      const mine = (queues.current.get(chat.id) ?? Promise.resolve()).then(() => request(accountId))
      queues.current.set(
        chat.id,
        mine
          .then(() => {
            queryClient.invalidateQueries({ queryKey: queryKeys.unreadTotal(accountId) })
            // Home's list of waiting customers leaves archived chats out.
            queryClient.invalidateQueries({ queryKey: queryKeys.conversations(accountId) })
          })
          .catch((error) => {
            patchConversation(chat.id, before)
            toast.error(`${failed}: ${getErrorMessage(error)}`)
          }),
      )
    }

    const assign = (chat: Conversation, toMe: boolean) => {
      if (!accountId || !currentUserId) return
      const request = toMe ? assignConversation(chat.id, accountId, currentUserId) : unassignConversation(chat.id, accountId)
      request
        .then((conversation) => {
          if (conversation?.id) publishConversationUpdate(conversation)
          toast.success(toMe ? "Assigned to you" : "Unassigned")
        })
        .catch((error) => toast.error(`Couldn't ${toMe ? "assign" : "unassign"} it: ${getErrorMessage(error)}`))
    }

    return {
      assign,
      // One place at a time, as the server keeps it: pinned or archived.
      pin: (chat: Conversation, pinned: boolean) =>
        save(
          chat,
          pinned ? { pinnedAt: new Date().toISOString(), archivedAt: null } : { pinnedAt: null },
          (account) => updateChatSettings(chat.id, account, { pinned }),
          pinned ? "Couldn't pin the chat" : "Couldn't unpin the chat",
        ),
      archive: (chat: Conversation, archived: boolean) =>
        save(
          chat,
          archived ? { archivedAt: new Date().toISOString(), pinnedAt: null } : { archivedAt: null },
          (account) => updateChatSettings(chat.id, account, { archived }),
          archived ? "Couldn't archive the chat" : "Couldn't unarchive the chat",
        ),
      mute: (chat: Conversation, mute: MuteFor) =>
        save(
          chat,
          { mutedUntil: mutedUntil(mute) },
          (account) => updateChatSettings(chat.id, account, { mute }),
          mute === "off" ? "Couldn't unmute the chat" : "Couldn't mute the chat",
        ),
      markUnread: (chat: Conversation) => {
        save(
          chat,
          { markedUnread: true },
          (account) => updateChatSettings(chat.id, account, { markedUnread: true }),
          "Couldn't mark it unread",
        )
        // Left open, the next message in it would mark it read again.
        if (pathname === `/dashboard/chat/${chat.id}`) router.push("/dashboard/chat")
      },
      markRead: (chat: Conversation) =>
        save(
          chat,
          { unreadCount: 0, markedUnread: false },
          (account) => markChatConversationRead(chat.id, account),
          "Couldn't mark it read",
        ),
    }
  }, [accountId, currentUserId, pathname, queryClient, router])
}

export type ChatActions = ReturnType<typeof useChatActions>
