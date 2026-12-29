import { memo } from "react"
import Link from "next/link"
import { Archive, ArchiveRestore, BellOff, CheckCheck, ChevronDown, MessageCircleMore, Pin } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { chatInitials } from "@/lib/chat-initials"
import { SwipeableRow } from "@/components/swipeable-row"
import { statusLabelOf, Tick, tickStateOf } from "@/components/status-pill"
import type { ChatActions } from "@/hooks/use-chat-actions"
import type { Conversation } from "@/hooks/use-whatsapp-conversations"
import { formatTimeLeft } from "@/lib/briefing"
import { chatTime, isMuted, isUnread } from "@/lib/chat-list"
import { replyWindow, windowEndOfRow } from "@/lib/reply-window"
import { displayLabel } from "@/lib/team-display"
import { cn } from "@/lib/utils"

export function ChatAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <Avatar className={cn("h-12 w-12 shrink-0", className)}>
      <AvatarFallback className="bg-border/60 text-sm font-semibold text-foreground">{chatInitials(name)}</AvatarFallback>
    </Avatar>
  )
}

/**
 * One chat: name and time, then ticks, the last message, and its markers.
 * Kept as drawn until something about this chat changes.
 */
export const ChatRow = memo(function ChatRow({
  chat,
  active,
  menuOpen,
  draft,
  now,
  currentUserId,
  actions,
  onArchive,
}: {
  chat: Conversation
  active: boolean
  menuOpen: boolean
  /** Typed here and not sent. */
  draft?: string
  now: number
  currentUserId: string | null
  actions: ChatActions
  onArchive: (chat: Conversation) => void
}) {
  const unread = isUnread(chat)
  const muted = isMuted(chat, now)
  const archived = chat.archivedAt !== null
  // Without a message of ours on record (an outgoing call, say) there is
  // nothing to tick, and a clock would claim it is still being sent.
  const ticks =
    chat.lastMessageDirection === "outbound" && !chat.lastIsReaction && (chat.lastMessageId ?? chat.lastMessageStatus) !== null
  // `accepted` means queued at Meta, as in the open chat: not a tick yet.
  const status = chat.lastMessageStatus === "accepted" ? "pending" : (chat.lastMessageStatus ?? "pending")

  return (
    <div data-chat-id={chat.id} className="group relative">
      <SwipeableRow
        className="rounded-none"
        // Dragging on after press and hold opened the menu must not swipe too.
        left={
          menuOpen
            ? undefined
            : unread
            ? { label: "Read", icon: CheckCheck, tone: "bg-primary text-primary-foreground", onTrigger: () => actions.markRead(chat) }
            : {
                label: "Unread",
                icon: MessageCircleMore,
                tone: "bg-primary text-primary-foreground",
                onTrigger: () => actions.markUnread(chat),
              }
        }
        right={
          menuOpen
            ? undefined
            : {
                label: archived ? "Unarchive" : "Archive",
                icon: archived ? ArchiveRestore : Archive,
                tone: "bg-foreground-secondary text-background",
                onTrigger: () => onArchive(chat),
              }
        }
      >
        <Link
          href={`/dashboard/chat/${chat.id}`}
          aria-current={active ? "page" : undefined}
          draggable={false}
          className={cn(
            "flex select-none items-center gap-3 px-3 transition-colors duration-fast [-webkit-touch-callout:none]",
            active || menuOpen ? "bg-muted" : "hover:bg-accent",
          )}
        >
          <ChatAvatar name={chat.name} />
          <div className="min-w-0 flex-1 border-b border-border-subtle py-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className={cn("truncate text-base", unread ? "font-semibold" : "font-normal")}>{chat.name}</h3>
              <span className={cn("shrink-0 text-xs tabular-nums", unread ? "font-medium text-primary-emphasis" : "text-foreground-secondary")}>
                {chatTime(chat.lastMessageAt, now)}
              </span>
            </div>
            <div className="mt-0.5 flex h-5 items-center gap-1">
              {ticks && !draft && (
                <span className="flex shrink-0">
                  <span className="sr-only">{status === "pending" ? "Sending" : statusLabelOf(status)}: </span>
                  <Tick state={status === "pending" ? "queued" : tickStateOf(status)} className="h-4" />
                </span>
              )}
              <p className={cn("min-w-0 flex-1 truncate text-sm", unread ? "text-foreground" : "text-foreground-secondary")}>
                {draft ? (
                  <>
                    <span className="text-primary-emphasis">Draft:</span> {draft}
                  </>
                ) : (
                  chat.lastMessage
                )}
              </p>
              <span className="ml-1 flex shrink-0 items-center gap-1.5 text-muted-foreground transition-[margin] duration-fast lg:group-focus-within:mr-6 lg:group-hover:mr-6">
                {muted && <BellOff className="h-4 w-4" role="img" aria-label="Muted" />}
                {chat.pinnedAt && <Pin className="h-4 w-4 rotate-45" role="img" aria-label="Pinned" />}
                {unread && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-emphasis px-1.5 text-xs font-semibold tabular-nums text-card">
                    {chat.unreadCount > 0 ? chat.unreadCount : null}
                    <span className="sr-only">{chat.unreadCount > 0 ? " unread" : "Marked unread"}</span>
                  </span>
                )}
              </span>
            </div>
            <RowNote chat={chat} currentUserId={currentUserId} now={now} />
          </div>
        </Link>
      </SwipeableRow>
      {/* The same menu as a right-click. Phones press and hold instead. */}
      <button
        type="button"
        aria-label={`More for ${chat.name}`}
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          e.currentTarget.dispatchEvent(
            new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: box.left, clientY: box.bottom }),
          )
        }}
        className="focus-ring absolute right-2 top-8 hidden h-7 w-7 items-center justify-center rounded text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 lg:flex"
      >
        <ChevronDown className="h-5 w-5" />
      </button>
    </div>
  )
})

/** About how tall the row is: with a note under the message, or without. */
export const rowHeight = (chat: Conversation, now: number) =>
  chat.needsPersonAt || chat.assigneeId || chat.labels.length > 0 || replyWindow(windowEndOfRow(chat), now)?.urgent ? 91 : 73

/** The one thing worth knowing about a chat before opening it, or nothing. */
function RowNote({ chat, currentUserId, now }: { chat: Conversation; currentUserId: string | null; now: number }) {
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
  return <p className="mt-0.5 truncate text-xs text-muted-foreground">{parts.join(", ")}</p>
}
