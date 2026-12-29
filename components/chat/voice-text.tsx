"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { Loader2, TextQuote } from "lucide-react"
import { getErrorMessage } from "@/lib/errors"
import { transcribeVoice } from "@/services/api"

/** Longer than this it is folded, so one message doesn't fill the screen. */
const FOLD_CHARS = 400

/** What the customer said, under their voice message; written out when asked. */
export function VoiceText({
  accountId,
  conversationId,
  messageId,
  transcript,
}: {
  accountId: string
  conversationId: string
  messageId: string
  /** Empty when nobody spoke; not there when it wasn't written out yet. */
  transcript?: string
}) {
  const [unfolded, setUnfolded] = useState(false)
  const write = useMutation({ mutationFn: () => transcribeVoice(conversationId, messageId, accountId), retry: false })
  const text = transcript ?? write.data?.transcript

  if (text === undefined) {
    return (
      <div className="mt-0.5">
        <button
          type="button"
          disabled={write.isPending}
          onClick={() => write.mutate()}
          className="focus-ring -mx-1 inline-flex min-h-9 items-center gap-1.5 rounded-md px-1 text-[13px] font-medium text-primary-emphasis disabled:opacity-70"
        >
          {write.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <TextQuote className="h-4 w-4" aria-hidden />}
          {write.isPending ? "Writing it out…" : write.isError ? "Try again" : "Show as text"}
        </button>
        {write.isError && (
          <p role="alert" className="max-w-64 text-xs text-destructive">
            {getErrorMessage(write.error) || "Couldn't write out this voice message."}
          </p>
        )}
      </div>
    )
  }
  if (!text) return <p className="mt-1 text-[13px] italic text-foreground-secondary">No words heard</p>
  const long = text.length > FOLD_CHARS
  return (
    <div className="mt-1 max-w-72 border-t border-border-subtle pt-1.5">
      <p className="wa-text whitespace-pre-wrap break-words" dir="auto">
        {long && !unfolded ? `${text.slice(0, FOLD_CHARS).replace(/\s+\S*$/, "")}…` : text}
      </p>
      {long && (
        <button type="button" onClick={() => setUnfolded(!unfolded)} className="focus-ring min-h-8 rounded-md text-[13px] font-medium text-primary-emphasis">
          {unfolded ? "Show less" : "Read more"}
        </button>
      )}
    </div>
  )
}
