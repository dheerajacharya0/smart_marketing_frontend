"use client"

import { useState } from "react"
import { Bot, UserRound } from "lucide-react"
import { toast } from "react-hot-toast"

import { Button } from "@/components/ui/button"
import { publishConversationUpdate } from "@/hooks/use-whatsapp-conversations"
import { getErrorMessage } from "@/lib/errors"
import type { Answering } from "@/lib/who-answers"
import { cn } from "@/lib/utils"
import { assignConversation, unassignConversation } from "@/services/api"

/**
 * Who is answering this chat, with the one tap that changes it. Taking over
 * assigns the chat to you, which is what keeps the AI out.
 */
export function AnsweringBar({
  answering,
  conversationId,
  accountId,
  currentUserId,
}: {
  answering: Answering
  conversationId: string
  accountId: string
  currentUserId: string | null
}) {
  const [busy, setBusy] = useState(false)

  const change = async (run: () => ReturnType<typeof assignConversation>, failed: string) => {
    setBusy(true)
    try {
      const updated = await run()
      if (updated?.id) publishConversationUpdate(updated)
    } catch (err) {
      toast.error(getErrorMessage(err) || failed)
    } finally {
      setBusy(false)
    }
  }

  const ai = answering.by === "ai"
  const Icon = ai ? Bot : UserRound
  const text = ai
    ? answering.waitMinutes
      ? `AI answers if nobody replies in ${answering.waitMinutes} min`
      : "AI is answering"
    : answering.by === "you"
      ? "You are answering"
      : `${answering.name} is answering`

  return (
    <div className="flex h-9 items-center gap-2 border-b border-border-subtle bg-card px-4 text-xs text-foreground-secondary">
      <Icon aria-hidden className={cn("h-4 w-4 shrink-0", ai && "text-primary-emphasis")} />
      <p className="min-w-0 flex-1 truncate" role="status">
        {text}
      </p>
      {/* Taller than the line they sit in: a thumb needs the room. */}
      {ai && currentUserId && (
        <Button
          variant="link"
          className="relative z-10 h-11 shrink-0 px-0 text-xs text-primary-emphasis"
          disabled={busy}
          onClick={() => change(() => assignConversation(conversationId, accountId, currentUserId), "Couldn't take over this chat")}
        >
          Take over
        </Button>
      )}
      {answering.by === "you" && answering.canHandBack && (
        <Button
          variant="link"
          className="relative z-10 h-11 shrink-0 px-0 text-xs text-primary-emphasis"
          disabled={busy}
          onClick={() => change(() => unassignConversation(conversationId, accountId), "Couldn't hand this chat back")}
        >
          Hand back to AI
        </Button>
      )}
    </div>
  )
}
