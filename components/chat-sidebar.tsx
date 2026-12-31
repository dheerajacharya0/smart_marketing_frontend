"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  BellOff,
  CheckCheck,
  MessageCircleMore,
  MessagesSquare,
  Pin,
  PinOff,
  PlugZap,
  SearchX,
  Star,
  Tag,
  UserCheck,
  UserMinus,
  UserRound,
} from "lucide-react"
import toast from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenuCheckboxItem, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Chip, FILTER_ITEM, FilterChips, FilterGroup, MoreFilters, PickedChip } from "@/components/filter-chips"
import { ListNew, ListScroll, ListSearch, ListShortcut, ListSkeleton } from "@/components/list-pane"
import { EmptyState } from "@/components/empty-state"
import { LoadFailed } from "@/components/load-failed"
import { ChatRow, rowHeight } from "@/components/chat/chat-row"
import { MessageHits } from "@/components/chat/message-hits"
import { ConversationLabels } from "@/components/chat/conversation-meta"
import { GROUP_SIZE, RowGroup } from "@/components/chat/row-group"
import { useChatActions } from "@/hooks/use-chat-actions"
import { useFlowHandoffs } from "@/hooks/use-flow-handoffs"
import { useContactTags, useMessageSearch, useStarredMessages } from "@/hooks/use-queries"
import { useTeamMembers } from "@/hooks/use-team-members"
import { useChatDrafts } from "@/hooks/use-chat-drafts"
import { useWhatsappConversations, type Conversation } from "@/hooks/use-whatsapp-conversations"
import {
  ALL_CHATS,
  byPinnedThenNewest,
  inView,
  isMuted,
  isUnread,
  matchesSearch,
  type ChatView,
} from "@/lib/chat-list"
import { displayLabel } from "@/lib/team-display"
import type { MuteFor } from "@/services/api"

const ANY = "any"
const UNASSIGNED = "unassigned"

export function ChatSidebar() {
  const pathname = usePathname()
  const { conversations, loading, error, retry, context } = useWhatsappConversations()
  const accountId = context?.accountId ?? null
  // Listening here too: a chatbot's handoff that arrives with no chat open is
  // still there, with what it asked, when the chat is opened.
  useFlowHandoffs(accountId)
  const { data: accountLabels } = useContactTags(accountId)
  const { assignees, currentUserId } = useTeamMembers(accountId)
  const actions = useChatActions(accountId, currentUserId)
  const drafts = useChatDrafts()

  const [view, setView] = useState<ChatView>(ALL_CHATS)
  /** The viewer's starred messages, in place of the chats. */
  const [starredOpen, setStarredOpen] = useState(false)
  const starred = useStarredMessages(context?.accountId, context?.phoneNumberId, undefined, starredOpen)
  const [query, setQuery] = useState("")
  const search = query.trim()
  // Typing filters names at once; messages are looked up once it pauses.
  const [settled, setSettled] = useState("")
  useEffect(() => {
    const id = setTimeout(() => setSettled(search), 300)
    return () => clearTimeout(id)
  }, [search])
  const hits = useMessageSearch(context?.accountId, context?.phoneNumberId, settled)

  // Times and "left to reply" move on while the list stays open.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])

  // Pressed is not state: every scroll starts with a finger on a row, and would
  // redraw the list. It becomes the menu's row when the menu opens.
  const pressedId = useRef<string | null>(null)
  const [menuId, setMenuId] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [dialog, setDialog] = useState<{ kind: "mute" | "labels"; id: string } | null>(null)
  const find = (id: string | null | undefined) => conversations.find((c) => c.id === id)
  const menuChat = find(menuId)
  const dialogChat = find(dialog?.id)

  // Every label in the account, plus the ones on loaded rows (a label added a
  // moment ago) and the active one, so it never disappears while selected.
  const knownLabels = useMemo(() => {
    const set = new Set<string>(accountLabels?.map((t) => t.tag))
    conversations.forEach((c) => c.labels.forEach((l) => set.add(l)))
    if (view.label) set.add(view.label)
    return [...set].sort()
  }, [accountLabels, conversations, view.label])

  const isOpen = (c: Conversation) => pathname === `/dashboard/chat/${c.id}`
  const inThisView = (c: Conversation) =>
    inView(c, view) ||
    // A search looks through the archive too.
    (!!search && view.show !== "archived" && inView({ ...c, archivedAt: null }, view)) ||
    // Reading a chat under "Unread" must not pull it from under the reader.
    (view.show === "unread" && isOpen(c) && inView(c, { ...view, show: "all" }))
  const shown = conversations.filter((c) => inThisView(c) && (!search || matchesSearch(c, search))).sort(byPinnedThenNewest)
  const messageHits =
    settled === search && search.length >= 2
      ? (hits.data ?? []).filter((m) => {
          const chat = find(m.conversationId)
          return chat && inThisView(chat)
        })
      : []

  const archived = conversations.filter((c) => c.archivedAt !== null)
  const archivedUnread = archived.filter(isUnread).length
  const unreadChats = conversations.filter((c) => inView(c, { show: "unread" })).length
  const waiting = conversations.filter((c) => inView(c, { show: "needs-person" })).length
  const filtered = (view.show !== "all" || !!view.assignee || !!view.label)
  const teammates = assignees.filter((a) => a.userId !== currentUserId)
  const mine = !!currentUserId && view.assignee === currentUserId
  const others = view.assignee && !mine ? view.assignee : ANY
  const team = [[ANY, "Anyone"], [UNASSIGNED, "Unassigned"], ...teammates.map((a) => [a.userId, a.name] as const)] as const

  const archive = useCallback((chat: Conversation) => {
    const wasPinned = chat.pinnedAt !== null
    const putAway = chat.archivedAt === null
    actions.archive(chat, putAway)
    toast(
      (t) => (
        <span className="flex items-center gap-3">
          {putAway ? "Chat archived" : "Chat unarchived"}
          <button
            type="button"
            className="focus-ring min-h-11 px-2 font-semibold text-primary-emphasis"
            onClick={() => {
              toast.dismiss(t.id)
              if (putAway && wasPinned) actions.pin(chat, true)
              else actions.archive(chat, !putAway)
            }}
          >
            Undo
          </button>
        </span>
      ),
      { id: "chat-archived", duration: 5000 },
    )
  }, [actions])

  /** The chat under the pointer, for the one menu the whole list shares. */
  const pickRow = (e: React.SyntheticEvent) => {
    const id = (e.target as Element).closest<HTMLElement>("[data-chat-id]")?.dataset.chatId
    if (id) pressedId.current = id
    // Between rows there is nothing to act on.
    else e.preventDefault()
  }

  const groups = Array.from({ length: Math.ceil(shown.length / GROUP_SIZE) }, (_, i) => {
    const chats = shown.slice(i * GROUP_SIZE, (i + 1) * GROUP_SIZE)
    return (
      <RowGroup
        key={i}
        count={chats.length}
        estimate={chats.reduce((height, chat) => height + rowHeight(chat, now), 0)}
        startsDrawn={i < 2}
      >
        {() =>
          chats.map((chat) => (
            <ChatRow
              key={chat.id}
              chat={chat}
              active={isOpen(chat)}
              menuOpen={menuOpen && menuId === chat.id}
              draft={isOpen(chat) ? undefined : drafts[chat.id]}
              now={now}
              currentUserId={currentUserId}
              actions={actions}
              onArchive={archive}
            />
          ))
        }
      </RowGroup>
    )
  })

  return (
    <div className="flex h-full w-full flex-col border-r border-border-subtle bg-card lg:w-80 xl:w-96">
      <h1 className="sr-only">Chats</h1>
      {view.show === "archived" || starredOpen ? (
        <div className="flex items-center gap-2 border-b border-border-subtle px-2 py-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-11"
            aria-label="Back to all chats"
            onClick={() => (starredOpen ? setStarredOpen(false) : setView(ALL_CHATS))}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h2 className="text-lg font-semibold">{starredOpen ? "Starred messages" : "Archived"}</h2>
        </div>
      ) : (
        <div className="space-y-2 px-3 pb-2 pt-3">
          <div className="flex items-center gap-2">
            <ListSearch label="Search chats and messages" placeholder="Search chats, messages" value={query} onChange={setQuery} />
            <ListNew label="New conversation" href="/dashboard/chat/new" />
          </div>
          <FilterChips label="Which chats">
            <Chip on={!filtered} onClick={() => setView(ALL_CHATS)}>
              All
            </Chip>
            <Chip
              on={view.show === "unread"}
              count={unreadChats}
              onClick={() => setView({ ...view, show: view.show === "unread" ? "all" : "unread" })}
            >
              Unread
            </Chip>
            {currentUserId && (
              <Chip on={mine} onClick={() => setView({ ...view, assignee: mine ? undefined : currentUserId })}>
                Mine
              </Chip>
            )}
            <MoreFilters>
              <DropdownMenuCheckboxItem
                className={FILTER_ITEM}
                checked={view.show === "needs-person"}
                onCheckedChange={(on) => setView({ ...view, show: on ? "needs-person" : "all" })}
              >
                <span className="flex-1">Needs a person</span>
                {waiting > 0 && <span className="tabular-nums text-muted-foreground">{waiting}</span>}
              </DropdownMenuCheckboxItem>
              <DropdownMenuItem inset className={FILTER_ITEM} onSelect={() => setStarredOpen(true)}>
                Starred messages
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <FilterGroup
                title="Handled by"
                value={others}
                options={team}
                onChange={(value) => setView({ ...view, assignee: value === ANY ? undefined : value })}
              />
              {knownLabels.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <FilterGroup
                    title="Label"
                    value={view.label ?? ANY}
                    options={[[ANY, "Any label"], ...knownLabels.map((l) => [l, displayLabel(l)] as const)]}
                    onChange={(value) => setView({ ...view, label: value === ANY ? undefined : value })}
                  />
                </>
              )}
            </MoreFilters>
            {view.show === "needs-person" && (
              <PickedChip onClear={() => setView({ ...view, show: "all" })}>Needs a person</PickedChip>
            )}
            {others !== ANY && (
              <PickedChip onClear={() => setView({ ...view, assignee: undefined })}>
                {team.find(([id]) => id === others)?.[1] ?? "Teammate not found"}
              </PickedChip>
            )}
            {view.label && (
              <PickedChip onClear={() => setView({ ...view, label: undefined })}>{displayLabel(view.label)}</PickedChip>
            )}
          </FilterChips>
        </div>
      )}

      <ListScroll>
        {loading ? (
          <ListSkeleton label="Loading chats" />
        ) : error ? (
          // Before "no account" and the list: a failed lookup leaves both empty.
          <LoadFailed className="px-4 py-10" message="Couldn't load your conversations. Messages still arrive." onRetry={retry} />
        ) : !context ? (
          <EmptyState
            plain
            icon={PlugZap}
            title="No account connected"
            description="Link a WhatsApp Business account to start receiving messages."
            className="px-4 py-10"
          />
        ) : starredOpen ? (
          starred.isError ? (
            <LoadFailed className="px-4 py-10" message="Couldn't load your starred messages." onRetry={() => void starred.refetch()} />
          ) : !starred.data ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">Loading…</p>
          ) : starred.data.length === 0 ? (
            <EmptyState
              plain
              icon={Star}
              title="No starred messages"
              description="Star a message to find it here later. Only you see your stars."
              className="px-4 py-10"
            />
          ) : (
            <MessageHits hits={starred.data} now={now} nameOf={(id) => find(id)?.name ?? "Customer"} />
          )
        ) : (
          <>
            {!search && !filtered && waiting > 0 && (
              <ListShortcut icon={UserRound} count={waiting} countLabel="waiting" onClick={() => setView({ show: "needs-person" })}>
                Needs a person
              </ListShortcut>
            )}
            {!search && !filtered && archived.length > 0 && (
              <ListShortcut icon={Archive} count={archivedUnread} countLabel="with unread messages" onClick={() => setView({ show: "archived" })}>
                Archived
              </ListShortcut>
            )}
            {search && shown.length > 0 && <ListHeading>Chats</ListHeading>}
            <ContextMenu
              onOpenChange={(open) => {
                setMenuOpen(open)
                if (open) setMenuId(pressedId.current)
                if (open) navigator.vibrate?.(8)
              }}
            >
              <ContextMenuTrigger asChild>
                <div
                  onContextMenu={pickRow}
                  onPointerDown={pickRow}
                  onClickCapture={(e) => {
                    // Lifting the finger that opened the menu is not a tap on the chat.
                    if (!menuOpen || !menuChat) return
                    e.preventDefault()
                    e.stopPropagation()
                  }}
                >
                  {groups}
                </div>
              </ContextMenuTrigger>
              {menuChat && (
                <ContextMenuContent className="w-56">
                  <RowMenu
                    chat={menuChat}
                    muted={isMuted(menuChat, now)}
                    mine={menuChat.assigneeId !== null && menuChat.assigneeId === currentUserId}
                    canAssign={!!currentUserId}
                    actions={actions}
                    onArchive={() => archive(menuChat)}
                    // After the menu has closed and given the focus back.
                    onDialog={(kind) => setTimeout(() => setDialog({ kind, id: menuChat.id }), 0)}
                  />
                </ContextMenuContent>
              )}
            </ContextMenu>

            {search.length < 2 ? null : settled !== search || hits.isLoading ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">Searching messages…</p>
            ) : hits.isError ? (
              <LoadFailed className="px-4 py-6" message="Couldn't search messages." onRetry={() => void hits.refetch()} />
            ) : messageHits.length > 0 ? (
              <>
                <ListHeading>Messages</ListHeading>
                <MessageHits hits={messageHits} search={search} now={now} nameOf={(id) => find(id)?.name ?? ""} />
              </>
            ) : null}

            {shown.length === 0 && (search.length < 2 || (messageHits.length === 0 && settled === search && hits.isSuccess)) ? (
              search || filtered ? (
                <EmptyState
                  plain
                  icon={SearchX}
                  title={view.show === "archived" ? "No archived chats" : "No chats match"}
                  description={
                    view.show === "archived"
                      ? "Chats you archive wait here, quietly. Your teammates still see them in their own lists."
                      : search
                        ? "Try part of a name, a number, or a word from a message."
                        : "Nothing here right now."
                  }
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setQuery("")
                        setView(ALL_CHATS)
                      }}
                    >
                      Show all chats
                    </Button>
                  }
                  className="px-4 py-10"
                />
              ) : archived.length === 0 ? (
                <EmptyState
                  plain
                  icon={MessagesSquare}
                  title="No conversations yet"
                  description="A thread appears here the moment someone messages your WhatsApp number."
                  className="px-4 py-10"
                />
              ) : null
            ) : null}
          </>
        )}
      </ListScroll>

      <Dialog open={!!dialogChat} onOpenChange={(open) => !open && setDialog(null)}>
        {dialogChat && dialog?.kind === "mute" && (
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Mute {dialogChat.name}</DialogTitle>
              <DialogDescription>New messages still arrive, without a sound or notification for you. Your team isn&apos;t affected.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              {(
                [
                  ["8h", "8 hours"],
                  ["1w", "1 week"],
                  ["always", "Always"],
                ] as [MuteFor, string][]
              ).map(([mute, label]) => (
                <Button
                  key={mute}
                  variant="outline"
                  className="h-11"
                  onClick={() => {
                    actions.mute(dialogChat, mute)
                    setDialog(null)
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          </DialogContent>
        )}
        {dialogChat && dialog?.kind === "labels" && accountId && (
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Labels for {dialogChat.name}</DialogTitle>
              <DialogDescription>They stay with the customer, for your whole team.</DialogDescription>
            </DialogHeader>
            <ConversationLabels
              conversationId={dialogChat.id}
              accountId={accountId}
              labels={dialogChat.labels}
              knownLabels={knownLabels}
            />
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}

function RowMenu({
  chat,
  muted,
  mine,
  canAssign,
  actions,
  onArchive,
  onDialog,
}: {
  chat: Conversation
  muted: boolean
  mine: boolean
  canAssign: boolean
  actions: ReturnType<typeof useChatActions>
  onArchive: () => void
  onDialog: (kind: "mute" | "labels") => void
}) {
  const items: [typeof Pin, string, () => void][] = [
    chat.archivedAt ? [ArchiveRestore, "Unarchive chat", onArchive] : [Archive, "Archive chat", onArchive],
    muted ? [Bell, "Unmute", () => actions.mute(chat, "off")] : [BellOff, "Mute notifications", () => onDialog("mute")],
    chat.pinnedAt ? [PinOff, "Unpin chat", () => actions.pin(chat, false)] : [Pin, "Pin chat", () => actions.pin(chat, true)],
    isUnread(chat)
      ? [CheckCheck, "Mark as read", () => actions.markRead(chat)]
      : [MessageCircleMore, "Mark as unread", () => actions.markUnread(chat)],
    [Tag, "Labels", () => onDialog("labels")],
  ]
  const item = ([Icon, label, onSelect]: (typeof items)[number]) => (
    <ContextMenuItem key={label} onSelect={onSelect} className="min-h-11 gap-3 sm:min-h-9">
      <Icon className="h-4 w-4 text-muted-foreground" aria-hidden /> {label}
    </ContextMenuItem>
  )
  return (
    <>
      {items.map(item)}
      {canAssign && (
        <>
          <ContextMenuSeparator />
          {item(mine ? [UserMinus, "Unassign", () => actions.assign(chat, false)] : [UserCheck, "Assign to me", () => actions.assign(chat, true)])}
        </>
      )}
    </>
  )
}

function ListHeading({ children }: { children: ReactNode }) {
  return <h2 className="px-4 pb-1 pt-3 text-sm font-medium text-primary-emphasis">{children}</h2>
}
