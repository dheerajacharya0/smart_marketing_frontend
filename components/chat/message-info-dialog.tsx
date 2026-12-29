"use client"

import { useQuery } from "@tanstack/react-query"

import { LoadFailed } from "@/components/load-failed"
import { Tick } from "@/components/status-pill"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { ConversationMessage } from "@/hooks/use-chat-messages"
import { formatDateTimeShort } from "@/lib/format-date"
import { getMessageInfo } from "@/services/api"

/** When one of our messages was sent, delivered and read. */
export function MessageInfoDialog({
  message,
  conversationId,
  accountId,
  onClose,
}: {
  message: ConversationMessage
  conversationId: string
  accountId: string
  onClose: () => void
}) {
  const { data, isError, refetch } = useQuery({
    // The status too: "Read" can come in while this is open.
    queryKey: ["message-info", accountId, message.id, message.status],
    queryFn: () => getMessageInfo(conversationId, message.id, accountId),
    placeholderData: (previous) => previous,
  })
  const rows = [
    ...(message.media?.voice ? ([["read", "Played", data?.playedAt]] as const) : []),
    ["read", "Read", data?.readAt],
    // WhatsApp can report "read" and never "delivered".
    ["delivered", "Delivered", data?.deliveredAt ?? data?.readAt],
    ["sent", "Sent", message.timestamp.toISOString()],
  ] as const
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Message info</DialogTitle>
          <DialogDescription>Read shows only if the customer has read receipts on.</DialogDescription>
        </DialogHeader>
        {isError ? (
          <LoadFailed message="Couldn't load the times." onRetry={() => void refetch()} />
        ) : (
          <dl className="divide-y divide-border-subtle">
            {rows.map(([state, label, at]) => (
              <div key={label} className="flex min-h-12 items-center gap-3">
                <Tick state={state} />
                <dt className="flex-1 text-base">{label}</dt>
                <dd className="text-sm tabular-nums text-foreground-secondary">
                  {at ? formatDateTimeShort(at) : data ? "Not yet" : "…"}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </DialogContent>
    </Dialog>
  )
}
