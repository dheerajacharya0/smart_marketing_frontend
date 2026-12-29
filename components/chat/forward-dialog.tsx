"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import toast from "react-hot-toast"

import { ChatAvatar } from "@/components/chat/chat-row"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { ConversationMessage } from "@/hooks/use-chat-messages"
import type { Conversation } from "@/hooks/use-whatsapp-conversations"
import { REPLY_WINDOW_MS } from "@/lib/briefing"
import { byPinnedThenNewest, matchesSearch } from "@/lib/chat-list"
import { getErrorMessage } from "@/lib/errors"
import { forwardMessage } from "@/services/api"

/** WhatsApp's own limit for one forward. */
const MAX_CHATS = 5

/**
 * Nothing at all in 24 hours, so nothing from the customer either. One where
 * only we wrote lately may be closed too; the backend says so when we try.
 */
const isClosed = (c: Conversation, now: number) => now - c.lastMessageAt.getTime() > REPLY_WINDOW_MS

export function ForwardDialog({
  message,
  conversationId,
  accountId,
  chats,
  onClose,
}: {
  message: ConversationMessage
  conversationId: string
  accountId: string
  chats: Conversation[]
  onClose: () => void
}) {
  const [now] = useState(() => Date.now())
  const [query, setQuery] = useState("")
  const [picked, setPicked] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  /** Why it didn't go to a chat, by chat. */
  const [failed, setFailed] = useState<Record<string, string>>({})
  const shown = chats.filter((c) => matchesSearch(c, query)).sort((a, b) => Number(isClosed(a, now)) - Number(isClosed(b, now)) || byPinnedThenNewest(a, b))
  const full = picked.length >= MAX_CHATS

  const send = async () => {
    setSending(true)
    try {
      const results = await forwardMessage(conversationId, message.id, accountId, picked)
      const went = results.filter((r) => r.sent)
      const missed = results.filter((r) => !r.sent)
      if (went.length) {
        toast.success(`Forwarded to ${went.length} ${went.length === 1 ? "chat" : "chats"}`)
      }
      if (!missed.length) return onClose()
      setFailed(
        Object.fromEntries(
          missed.map((r) => [
            r.conversationId,
            r.code === "OUTSIDE_24H_WINDOW" ? "Not sent: their 24-hour reply time is over" : `Not sent: ${r.message ?? "something went wrong"}`,
          ]),
        ),
      )
      setPicked([])
    } catch (err) {
      toast.error(getErrorMessage(err) || "Couldn't forward the message")
    }
    setSending(false)
  }

  return (
    // While it's going out, closing would hide which chats got it.
    <Dialog open onOpenChange={(open) => !open && !sending && onClose()}>
      <DialogContent className="flex max-h-[85dvh] max-w-md flex-col gap-3">
        <DialogHeader>
          <DialogTitle>Forward to</DialogTitle>
          <DialogDescription>Up to {MAX_CHATS} chats where the customer wrote in the last 24 hours.</DialogDescription>
        </DialogHeader>
        <Input type="search" aria-label="Search chats" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 shrink-0" />
        <ul className="-mx-2 min-h-0 flex-1 overflow-y-auto">
          {shown.map((chat) => {
            const on = picked.includes(chat.id)
            const closed = isClosed(chat, now)
            const off = sending || closed || (full && !on)
            const note = failed[chat.id] ?? (closed ? "24-hour reply time is over" : `+${chat.contactWaId}`)
            return (
              <li key={chat.id}>
                <label className={`flex min-h-14 items-center gap-3 rounded-md px-2 py-1.5 ${off ? "opacity-60" : "cursor-pointer hover:bg-accent"}`}>
                  <Checkbox
                    checked={on}
                    disabled={off}
                    aria-label={chat.name}
                    onCheckedChange={() => setPicked(on ? picked.filter((id) => id !== chat.id) : [...picked, chat.id])}
                  />
                  <ChatAvatar name={chat.name} className="h-10 w-10" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base">{chat.name}</span>
                    <span className={`block text-sm ${failed[chat.id] ? "text-destructive" : "truncate text-muted-foreground"}`}>{note}</span>
                  </span>
                </label>
              </li>
            )
          })}
          {shown.length === 0 && <li className="px-2 py-8 text-center text-sm text-muted-foreground">No chats match.</li>}
        </ul>
        <DialogFooter>
          <Button className="h-11 w-full" disabled={!picked.length || sending} onClick={() => void send()}>
            {sending && <Loader2 className="animate-spin" />}
            {picked.length ? `Forward to ${picked.length}` : "Forward"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
