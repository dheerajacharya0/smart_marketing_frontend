"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/empty-state"
import { LoadFailed } from "@/components/load-failed"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Search, Plus, MessagesSquare, PlugZap, SearchX, CheckCheck, UserCheck, UserMinus } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"
import toast from "react-hot-toast"
import {
  publishConversationUpdate,
  useWhatsappConversations,
  type Conversation,
} from "@/hooks/use-whatsapp-conversations"
import { queryKeys, useContactTags } from "@/hooks/use-queries"
import { SwipeableRow } from "@/components/swipeable-row"
import {
  assignConversation,
  markChatConversationRead,
  unassignConversation,
} from "@/services/api"
import { getErrorMessage } from "@/lib/errors"
import { useFlowHandoffs } from "@/hooks/use-flow-handoffs"
import { useTeamMembers } from "@/hooks/use-team-members"
import { ReplyRing } from "@/components/chat/reply-ring"
import { formatTimeLeft } from "@/lib/briefing"
import { replyWindow, windowEndOfRow } from "@/lib/reply-window"
import { displayLabel } from "@/lib/team-display"
import { cn } from "@/lib/utils"
import type { ConversationFilters } from "@/services/api"

function formatLastSeen(date: Date) {
  const diffMs = Date.now() - date.getTime()
  const diffMin = Math.round(diffMs / 60000)
  if (diffMin < 1) return "Just now"
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.round(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" })
}

// Assignment filter encoded as one select value.
const ALL = "all"
const MINE = "me"
const UNASSIGNED = "unassigned"
const NEEDS_PERSON = "needs-person"

export function ChatSidebar() {
  const pathname = usePathname()
  const [searchQuery, setSearchQuery] = useState("")
  const { conversations, loading, error, retry, context, filters, setFilters } = useWhatsappConversations()
  // Listening here too: a chatbot's handoff that arrives with no chat open is
  // still there, with what it asked, when the chat is opened.
  useFlowHandoffs(context?.accountId ?? null)
  const { data: accountLabels } = useContactTags(context?.accountId)
  const { assignees, currentUserId } = useTeamMembers(context?.accountId ?? null)
  const queryClient = useQueryClient()
  // The rings run down while the list stays open.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])
  const accountId = context?.accountId ?? null

  // Swipe actions on a phone: the two things done to a thread from the list
  // most often, without opening it. Both fold the returned row back into the
  // list the way the thread view does.
  const markRead = (conversationId: string) => {
    if (!accountId) return
    markChatConversationRead(conversationId, accountId)
      .then((conversation) => {
        if (conversation?.id) publishConversationUpdate(conversation)
        queryClient.invalidateQueries({ queryKey: queryKeys.unreadTotal(accountId) })
      })
      .catch((error) => toast.error(`Couldn't mark it read: ${getErrorMessage(error)}`))
  }
  const assignToMe = (conversationId: string) => {
    if (!accountId || !currentUserId) return
    assignConversation(conversationId, accountId, currentUserId)
      .then((conversation) => {
        if (conversation?.id) publishConversationUpdate(conversation)
        toast.success("Assigned to you")
      })
      .catch((error) => toast.error(`Couldn't assign it: ${getErrorMessage(error)}`))
  }
  const unassign = (conversationId: string) => {
    if (!accountId) return
    unassignConversation(conversationId, accountId)
      .then((conversation) => {
        if (conversation?.id) publishConversationUpdate(conversation)
        toast.success("Unassigned")
      })
      .catch((error) => toast.error(`Couldn't unassign it: ${getErrorMessage(error)}`))
  }

  // Every label in the account, plus the ones on loaded rows (a label added a
  // moment ago) and the active one, so it never disappears while selected.
  const knownLabels = useMemo(() => {
    const set = new Set<string>(accountLabels?.map((t) => t.tag))
    conversations.forEach((c) => c.labels.forEach((l) => set.add(l)))
    if (filters.label) set.add(filters.label)
    return [...set].sort()
  }, [accountLabels, conversations, filters.label])

  // Current assignment-select value derived from filters
  const assignmentValue = filters.needsPerson
    ? NEEDS_PERSON
    : filters.unassigned
    ? UNASSIGNED
    : filters.assigneeId
      ? filters.assigneeId === currentUserId
        ? MINE
        : filters.assigneeId
      : ALL

  const setAssignment = (value: string) => {
    const next: ConversationFilters = { label: filters.label }
    if (value === NEEDS_PERSON) next.needsPerson = true
    else if (value === UNASSIGNED) next.unassigned = true
    else if (value === MINE) next.assigneeId = currentUserId ?? undefined
    else if (value !== ALL) next.assigneeId = value
    setFilters(next)
  }

  const setLabelFilter = (value: string) => {
    setFilters({ ...filters, label: value === ALL ? undefined : value })
  }

  // Handed-off conversations need a human — surface them first.
  const filteredChats = conversations
    .filter((chat) => chat.name.toLowerCase().includes(searchQuery.toLowerCase()))
    .sort((a, b) => Number(!!b.needsPersonAt) - Number(!!a.needsPersonAt))

  const hasFilters = !!searchQuery || !!filters.label || !!filters.assigneeId || !!filters.unassigned || !!filters.needsPerson

  return (
    <div className="flex h-full w-full flex-col border-r border-border-subtle bg-card lg:w-80 xl:w-96">
      {/* Search + filters */}
      <div className="space-y-2 border-b border-border-subtle p-3">
        <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search conversations"
            className="h-11 pl-9 sm:h-10"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoComplete="off"
          />
        </div>
          <Button size="icon" className="h-11 w-11 shrink-0 sm:h-10 sm:w-10" asChild>
            <Link href="/dashboard/chat/new" aria-label="New conversation" title="New conversation">
              <Plus className="h-5 w-5" />
            </Link>
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select value={assignmentValue} onValueChange={setAssignment}>
            <SelectTrigger className="h-11 text-sm sm:h-9" aria-label="Whose chats">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All conversations</SelectItem>
              <SelectItem value={MINE}>Assigned to me</SelectItem>
              <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
              <SelectItem value={NEEDS_PERSON}>Needs a person</SelectItem>
              {assignees.length > 0 && <SelectSeparator />}
              {assignees
                .filter((a) => a.userId !== currentUserId)
                .map((a) => (
                  <SelectItem key={a.userId} value={a.userId}>
                    {a.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <Select value={filters.label ?? ALL} onValueChange={setLabelFilter}>
            <SelectTrigger className="h-11 text-sm sm:h-9" aria-label="Label">
              <SelectValue placeholder="Label" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All labels</SelectItem>
              {knownLabels.map((l) => (
                <SelectItem key={l} value={l}>
                  {displayLabel(l)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Conversation list */}
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-0.5 p-2">
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-start gap-3 p-3">
                <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-3.5 w-28" />
                    <Skeleton className="h-3 w-10" />
                  </div>
                  <Skeleton className="h-3 w-full max-w-44" />
                </div>
              </div>
            ))
          ) : error ? (
            // Before "no account" and the list: a failed lookup leaves both
            // empty, and a failed filter change leaves the previous filter's
            // rows under the new one.
            <LoadFailed
              className="px-4 py-10"
              message="Couldn't load your conversations. Messages still arrive."
              onRetry={() => (context ? setFilters(filters) : retry())}
            />
          ) : !context ? (
            <EmptyState
              plain
              icon={PlugZap}
              title="No account connected"
              description="Link a WhatsApp Business account to start receiving messages."
              className="px-4 py-10"
            />
          ) : filteredChats.length > 0 ? (
            filteredChats.map((chat) => {
              const active = pathname === `/dashboard/chat/${chat.id}`
              return (
                <SwipeableRow
                  key={chat.id}
                  left={
                    currentUserId && chat.assigneeId !== currentUserId
                      ? {
                          label: "Assign to me",
                          icon: UserCheck,
                          tone: "bg-primary text-primary-foreground",
                          onTrigger: () => assignToMe(chat.id),
                        }
                      : undefined
                  }
                  // Unread first — clearing a badge is the common case. On a
                  // read thread that's yours, the same swipe hands it back.
                  right={
                    chat.unreadCount > 0
                      ? {
                          label: "Mark read",
                          icon: CheckCheck,
                          tone: "bg-whatsapp text-white",
                          onTrigger: () => markRead(chat.id),
                        }
                      : currentUserId && chat.assigneeId === currentUserId
                        ? {
                            label: "Unassign",
                            icon: UserMinus,
                            tone: "bg-muted-foreground text-background",
                            onTrigger: () => unassign(chat.id),
                          }
                        : undefined
                  }
                >
                  <Link
                    href={`/dashboard/chat/${chat.id}`}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex items-center gap-3 rounded-lg p-3 transition-colors duration-fast ease-out-soft",
                      active ? "bg-sidebar-accent" : "hover:bg-accent/60",
                    )}
                  >
                    {/* Lit edge on the open thread — a filled row plus an accent
                        rail, so the selection survives a busy list. */}
                    {active && (
                      <span
                        aria-hidden
                        className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary"
                      />
                    )}
                    <ReplyRing name={chat.name} left={replyWindow(windowEndOfRow(chat), now)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3
                          className={cn(
                            "truncate text-sm",
                            chat.unreadCount > 0 ? "font-semibold" : "font-medium",
                          )}
                        >
                          {chat.name}
                        </h3>
                        <span className="shrink-0 text-xs tabular-nums text-foreground-secondary">
                          {formatLastSeen(chat.lastMessageAt)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p
                          className={cn(
                            "truncate text-sm",
                            chat.unreadCount > 0 ? "text-foreground" : "text-foreground-secondary",
                          )}
                        >
                          {chat.lastMessage}
                        </p>
                        {chat.unreadCount > 0 && (
                          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-whatsapp px-1.5 text-[11px] font-medium tabular-nums text-white">
                            {chat.unreadCount}
                          </span>
                        )}
                      </div>
                      <RowNote chat={chat} currentUserId={currentUserId} now={now} />
                    </div>
                  </Link>
                </SwipeableRow>
              )
            })
          ) : hasFilters ? (
            <EmptyState
              plain
              icon={SearchX}
              title="No conversations match"
              description="Try a different search, or clear the filters."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchQuery("")
                    setFilters({})
                  }}
                >
                  Clear filters
                </Button>
              }
              className="px-4 py-10"
            />
          ) : (
            <EmptyState
              plain
              icon={MessagesSquare}
              title="No conversations yet"
              description="A thread appears here the moment someone messages your WhatsApp number."
              className="px-4 py-10"
            />
          )}
        </div>
      </ScrollArea>

    </div>
  )
}

/** The one thing worth knowing about a chat before opening it, or nothing. */
function RowNote({
  chat,
  currentUserId,
  now,
}: {
  chat: Conversation
  currentUserId: string | null
  now: number
}) {
  const left = replyWindow(windowEndOfRow(chat), now)
  if (chat.needsPersonAt) return <p className="mt-0.5 truncate text-xs font-medium text-warning">Needs a person</p>
  if (left?.urgent) {
    return <p className="mt-0.5 truncate text-xs font-medium text-warning">{formatTimeLeft(left.leftMs)} left to reply</p>
  }
  const parts = [
    chat.assigneeId ? (chat.assigneeId === currentUserId ? "With you" : `With ${chat.assigneeName ?? "a teammate"}`) : null,
    ...chat.labels.slice(0, 2).map(displayLabel),
    chat.labels.length > 2 ? `+${chat.labels.length - 2}` : null,
  ].filter(Boolean)
  if (parts.length === 0) return null
  return <p className="mt-0.5 truncate text-xs text-foreground-secondary">{parts.join(", ")}</p>
}
