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
 * Who is answering this chat, with the one tap that changes it. The strand
 * above it takes the AI's colour or a person's. Taking over assigns the chat
 * to you, which is what keeps the AI out.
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
    <div className="border-b border-border-subtle bg-card">
      <Strand ai={ai} />
      <div className="flex min-h-11 items-center gap-2 px-4 text-sm">
        <Icon aria-hidden className={cn("h-4 w-4 shrink-0", ai ? "text-primary-emphasis" : "text-foreground-secondary")} />
        <p className="min-w-0 flex-1 truncate" role="status">
          {text}
        </p>
        {ai && currentUserId && (
          <Button
            variant="link"
            className="h-11 shrink-0 px-0"
            disabled={busy}
            onClick={() => change(() => assignConversation(conversationId, accountId, currentUserId), "Couldn't take over this chat")}
          >
            Take over
          </Button>
        )}
        {answering.by === "you" && answering.canHandBack && (
          <Button
            variant="link"
            className="h-11 shrink-0 px-0"
            disabled={busy}
            onClick={() => change(() => unassignConversation(conversationId, accountId), "Couldn't hand this chat back")}
          >
            Hand back to AI
          </Button>
        )}
      </div>
    </div>
  )
}

function Strand({ ai }: { ai: boolean }) {
  return (
    <svg viewBox="0 0 400 6" preserveAspectRatio="none" aria-hidden fill="none" className="stream block h-1.5 w-full">
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d={`M0,${1 + i * 1.3} C100,${5 - i * 1.3} 200,${i * 1.6} 300,${4.5 - i} L400,${1 + i * 1.3}`}
          vectorEffect="non-scaling-stroke"
          strokeWidth={1.2}
          className="transition-[stroke] duration-slow ease-out-soft"
          style={{ stroke: ai ? "var(--stream-3)" : "var(--stream-1)", opacity: 1 - i * 0.18 }}
        />
      ))}
    </svg>
  )
}
