"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "react-hot-toast"

import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { patchConversation, type Conversation } from "@/hooks/use-whatsapp-conversations"
import { getErrorMessage } from "@/lib/errors"
import { setChatBlocked } from "@/services/api"

/** Asks first, then blocks or unblocks this customer in WhatsApp. */
export function BlockDialog({
  conversation,
  accountId,
  windowClosed,
  onClose,
}: {
  conversation: Conversation
  accountId: string
  /** They last wrote more than 24 hours ago, when WhatsApp refuses a block. */
  windowClosed: boolean
  onClose: () => void
}) {
  // As it was when this opened, so the words stay while it closes.
  const [blocked] = useState(conversation.blockedAt !== null)
  const [busy, setBusy] = useState(false)
  const tooLate = !blocked && windowClosed
  const { name } = conversation

  const run = async () => {
    setBusy(true)
    try {
      const { blockedAt } = await setChatBlocked(conversation.id, accountId, !blocked)
      patchConversation(conversation.id, { blockedAt })
      toast.success(blocked ? `${name} is unblocked` : `${name} is blocked`)
      onClose()
    } catch (err) {
      toast.error(getErrorMessage(err) || (blocked ? "Couldn't unblock them" : "Couldn't block them"))
      setBusy(false)
    }
  }
  return (
    <AlertDialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{tooLate ? `${name} can't be blocked now` : blocked ? `Unblock ${name}?` : `Block ${name}?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {tooLate
              ? "WhatsApp only lets a business block someone within 24 hours of their last message. If they write again, you can block them then."
              : blocked
                ? "They will be able to message and call this number again."
                : "They won't be able to message or call this number, and your team, campaigns and AI can't message them. Your chat stays here."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} className="h-11">
            {tooLate ? "Close" : "Cancel"}
          </AlertDialogCancel>
          {!tooLate && (
            <Button className="h-11" variant={blocked ? "default" : "destructive"} disabled={busy} onClick={() => void run()}>
              {busy && <Loader2 className="animate-spin" />} {blocked ? "Unblock" : "Block"}
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
