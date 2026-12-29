"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, ArrowRight, Ban, ChevronRight, Search, X } from "lucide-react"

import { AiTagsNote } from "@/components/chat/ai-tags-note"
import { ConversationAssignee, ConversationLabels } from "@/components/chat/conversation-meta"
import { NotesPanel } from "@/components/chat/notes-panel"
import { PaymentLinksStrip } from "@/components/chat/payment-links-strip"
import { CustomerThread } from "@/components/customer/customer-thread"
import { MediaTile } from "@/components/chat/shared-media"
import { MessageHits } from "@/components/chat/message-hits"
import { Button } from "@/components/ui/button"
import type { Conversation } from "@/hooks/use-whatsapp-conversations"
import { mapChatRows } from "@/hooks/use-chat-messages"
import { useSharedInChat, useStarredMessages } from "@/hooks/use-queries"
import { listContacts } from "@/services/api"

/**
 * Who you are talking to, opened from their name in the chat: who handles
 * them, labels, payments, your team's notes, and everything so far as a thread.
 * Covers the chat on a phone, lies over its edge on a laptop, and sits beside
 * it where there is room for both.
 */
export function CustomerPanel({
  conversation,
  accountId,
  phoneNumberId,
  knownLabels,
  payments,
  onSearch,
  onShared,
  onBlock,
  onClose,
}: {
  conversation: Conversation
  accountId: string
  phoneNumberId: string
  knownLabels: string[]
  /** `connected` false after a disconnect: past links still show. Null when never connected. */
  payments: { connected: boolean } | null
  onSearch: () => void
  /** Opens everything shared in this chat. */
  onShared: () => void
  onBlock: () => void
  onClose: () => void
}) {
  // A chat row has the WhatsApp number, not the customer's record: find it.
  const { data: contact } = useQuery({
    queryKey: ["contact-by-number", accountId, conversation.contactWaId],
    queryFn: async () => {
      const res = await listContacts(accountId, { search: conversation.contactWaId, limit: 10 })
      return res.items?.find((c) => c.waId === conversation.contactWaId) ?? null
    },
    staleTime: 60_000,
  })

  const { data: shared } = useSharedInChat(conversation.id, accountId, "media")
  const newest = shared ? mapChatRows(shared.pages[0]).slice(-4).reverse() : []

  const { data: starred } = useStarredMessages(accountId, phoneNumberId, conversation.id)

  return (
    <aside
      aria-label={`About ${conversation.name}`}
      className="absolute inset-0 z-30 flex h-full w-full flex-col border-l border-border-subtle bg-card lg:left-auto lg:w-96 lg:shadow-xl 2xl:static 2xl:z-auto 2xl:shrink-0 2xl:shadow-none"
    >
      <header className="flex min-h-16 items-center gap-2 border-b border-border-subtle px-3">
        <Button variant="ghost" size="icon" className="h-11 w-11 lg:hidden" aria-label="Back to the chat" onClick={onClose}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="min-w-0 flex-1 lg:pl-2">
          <h2 className="truncate text-base font-semibold">{conversation.name}</h2>
          <p className="truncate text-sm tabular-nums text-foreground-secondary">+{conversation.contactWaId}</p>
        </div>
        <Button variant="ghost" size="icon" className="hidden h-11 w-11 lg:inline-flex" aria-label="Close" onClick={onClose}>
          <X className="h-5 w-5" />
        </Button>
      </header>

      <div className="flex-1 space-y-7 overflow-y-auto p-4 lg:p-5">
        <section className="space-y-2">
          <button type="button" onClick={onSearch} className="focus-ring flex min-h-11 w-full items-center gap-3 rounded-md text-left text-sm font-semibold">
            <Search className="h-5 w-5 text-foreground-secondary" aria-hidden /> Search this chat
          </button>
          <button type="button" onClick={onShared} className="focus-ring flex min-h-11 w-full items-center justify-between rounded-md text-left text-sm font-semibold">
            Media, links and docs <ChevronRight className="h-5 w-5 text-foreground-secondary" aria-hidden />
          </button>
          {newest.length > 0 && (
            <div className="grid grid-cols-4 gap-1">
              {newest.map((m) => m.media && <MediaTile key={m.id} message={m} accountId={accountId} onOpen={onShared} />)}
            </div>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Handled by</h3>
          <ConversationAssignee
            conversationId={conversation.id}
            accountId={accountId}
            assigneeId={conversation.assigneeId}
            assigneeName={conversation.assigneeName}
          />
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Labels</h3>
          <ConversationLabels
            conversationId={conversation.id}
            accountId={accountId}
            labels={conversation.labels}
            knownLabels={knownLabels}
          />
          <AiTagsNote conversationId={conversation.id} accountId={accountId} />
        </section>

        {!!starred?.length && (
          <section className="space-y-1">
            <h3 className="text-sm font-semibold">Starred messages</h3>
            <div className="-mx-3 max-h-80 overflow-y-auto">
              {/* Closed on the way: on a phone the panel covers the chat. */}
              <MessageHits hits={starred} now={Date.now()} nameOf={() => conversation.name} onOpen={onClose} />
            </div>
          </section>
        )}

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">So far</h3>
          <CustomerThread
            accountId={accountId}
            contact={contact ?? null}
            conversationId={conversation.id}
            phoneNumberId={phoneNumberId}
            first={4}
          />
        </section>

        {payments && (
          <PaymentLinksStrip
            accountId={accountId}
            phoneNumberId={phoneNumberId}
            contactWaId={conversation.contactWaId}
            connected={payments.connected}
          />
        )}

        <NotesPanel conversationId={conversation.id} accountId={accountId} />

        {contact && (
          <Button asChild variant="outline" className="h-11 w-full">
            <Link href={`/dashboard/contacts/${contact.id}`}>
              Open full profile <ArrowRight />
            </Link>
          </Button>
        )}

        <Button variant="ghost" className="h-11 w-full justify-start px-2 text-destructive hover:text-destructive" onClick={onBlock}>
          <Ban /> {conversation.blockedAt ? "Unblock" : "Block"} {conversation.name}
        </Button>
      </div>
    </aside>
  )
}
