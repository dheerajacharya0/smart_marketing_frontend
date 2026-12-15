"use client"

import { useState } from "react"
import { Loader2, Sparkles, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { suggestReplies } from "@/services/api"
import { toastActionError } from "@/lib/plan-limit-toast"

/**
 * "Suggest replies": asks the AI for up to three drafts of the next reply.
 * Picking one puts it in the composer to edit; nothing is ever sent from
 * here. Each click uses one of the account's monthly AI reply suggestions,
 * so drafts are fetched only on request, never on opening a chat.
 *
 * The parent keys this by conversation, so drafts for one chat never show
 * in another.
 */
export function ReplySuggestions({
  accountId,
  conversationId,
  onPick,
}: {
  accountId: string
  conversationId: string
  onPick: (text: string) => void
}) {
  const [loading, setLoading] = useState(false)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [usage, setUsage] = useState<{ used: number; limit: number | null } | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const result = await suggestReplies(conversationId, accountId)
      setSuggestions(result.suggestions)
      setUsage({ used: result.used, limit: result.limit })
    } catch (err) {
      toastActionError(err, "Couldn't suggest replies. Try again.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={load}
          disabled={loading}
          className="h-8"
        >
          {loading ? (
            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="mr-1.5 h-4 w-4" />
          )}
          {suggestions.length ? "New suggestions" : "Suggest replies"}
        </Button>
        {usage && usage.limit !== null && (
          <span className="text-xs text-muted-foreground">
            {usage.used.toLocaleString("en-IN")} of {usage.limit.toLocaleString("en-IN")} this month
          </span>
        )}
        {suggestions.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ml-auto h-8 w-8"
            aria-label="Hide suggestions"
            onClick={() => setSuggestions([])}
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
      {suggestions.length > 0 && (
        <div className="space-y-1.5">
          {/* Capped: three long drafts must not push the thread off a phone
              screen with the keyboard open. */}
          <ul className="flex max-h-48 flex-col gap-1.5 overflow-y-auto" aria-label="Suggested replies">
            {suggestions.map((text) => (
              <li key={text}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(text)
                    setSuggestions([])
                  }}
                  className="w-full whitespace-pre-wrap break-words rounded-md border bg-muted/40 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {text}
                </button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            AI drafts: check facts and fill any [placeholders] before sending.
          </p>
        </div>
      )}
    </div>
  )
}
