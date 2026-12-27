"use client"

import { useState } from "react"
import { Bot } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { resumeAiAutoReply, type Conversation } from "@/services/api"
import { getErrorMessage } from "@/lib/errors"

/**
 * Shown while AI auto-reply is paused on a chat after handing it to the team.
 * Without it the pause could only run out, a day later: a customer who wrote
 * again that night got nothing, even when the team had already sorted them out.
 */
export function AiPausedBanner({
  conversationId,
  accountId,
  pausedUntil,
  summary,
  onResumed,
}: {
  conversationId: string
  accountId: string
  pausedUntil: Date
  /** What the AI says the customer wants; left out when it wrote none. */
  summary?: string | null
  onResumed: (conversation: Conversation) => void
}) {
  const [resuming, setResuming] = useState(false)

  const resume = async () => {
    setResuming(true)
    try {
      const conversation = await resumeAiAutoReply(conversationId, accountId)
      toast.success("AI auto-reply resumed for this chat")
      onResumed(conversation)
    } catch (err) {
      toast.error(getErrorMessage(err) || "Couldn't resume AI auto-reply")
    } finally {
      setResuming(false)
    }
  }

  const until = pausedUntil.toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  })

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-warning-soft p-3 text-foreground">
      <Bot className="h-5 w-5 shrink-0 self-start text-warning" />
      <div className="min-w-0 flex-1 basis-56 text-sm">
        <p>
          <span className="font-medium">AI passed this chat to you.</span> It stays quiet here until {until}.
        </p>
        {summary && (
          <p className="mt-1 break-words text-foreground" data-testid="ai-handoff-summary">
            <span className="font-medium">Customer wants:</span> {summary}
          </p>
        )}
      </div>
      <Button size="sm" variant="outline" className="ml-8 h-11 shrink-0 sm:ml-0 sm:h-10" onClick={resume} disabled={resuming}>
        {resuming ? "Handing back…" : "Hand back to AI"}
      </Button>
    </div>
  )
}
