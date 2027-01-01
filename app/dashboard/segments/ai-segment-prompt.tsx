"use client"

import { useEffect, useState } from "react"
import { Loader2, Sparkles, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { takeAudienceAsk } from "@/lib/audience-ask"
import { getErrorMessage } from "@/lib/errors"
import { draftSegmentWithAi, type SegmentDraft, type SegmentRules } from "@/services/api"

/** Same cap as the backend. */
export const MAX_AI_PROMPT_CHARS = 500

/**
 * "Describe who you want": the AI fills the rules below, nothing is saved.
 * The builder's own sentence and live count are what the owner checks before
 * saving; this box only says what the AI couldn't express.
 */
export function AiSegmentPrompt({
  accountId,
  onApply,
  onUndo,
  canUndo,
}: {
  accountId: string
  /** Put the AI's rules in the builder (and its name, if there is none yet). */
  onApply: (rules: SegmentRules, suggestedName: string) => void
  onUndo: () => void
  /** True while the last AI rules are still in place, untouched. */
  canUndo: boolean
}) {
  const [prompt, setPrompt] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SegmentDraft | null>(null)

  const text = prompt.trim()
  const tooLong = prompt.length > MAX_AI_PROMPT_CHARS

  const run = async (ask = text) => {
    if (busy || ask.length < 3 || ask.length > MAX_AI_PROMPT_CHARS) return
    setBusy(true)
    setError(null)
    try {
      const draft = await draftSegmentWithAi(accountId, ask)
      setResult(draft)
      if (draft.rules) onApply(draft.rules, draft.name)
    } catch (err) {
      setResult(null)
      setError(getErrorMessage(err, "The AI couldn't build the rules. Try again."))
    } finally {
      setBusy(false)
    }
  }

  // Already asked on the campaigns page: answer it on arrival.
  useEffect(() => {
    const asked = takeAudienceAsk()
    if (!asked) return
    setPrompt(asked)
    void run(asked)
    // Once, on arrival: the ask is cleared as it is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="space-y-2 rounded-lg border border-border-subtle bg-surface-2/60 p-3">
      <Label htmlFor="ai-segment-prompt" className="flex items-center gap-1.5">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden /> Describe who you want
      </Label>
      <Textarea
        id="ai-segment-prompt"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            void run()
          }
        }}
        rows={2}
        placeholder="VIP customers in Pune who haven't messaged in 2 months"
        disabled={busy}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={() => void run()} disabled={busy || text.length < 3 || tooLong}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
          Fill the rules
        </Button>
        {canUndo && (
          <Button type="button" size="sm" variant="ghost" onClick={onUndo} disabled={busy}>
            <Undo2 className="mr-2 h-4 w-4" /> Undo
          </Button>
        )}
        <span className={`text-xs ${tooLong ? "text-destructive" : "text-muted-foreground"}`}>
          {tooLong
            ? `${prompt.length}/${MAX_AI_PROMPT_CHARS} characters`
            : "The AI replaces the conditions below. Check them and the count before saving."}
        </span>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {result && (
        <div className="space-y-1 text-sm" aria-live="polite">
          {!result.rules && (
            <p className="font-medium text-destructive">
              The AI couldn&apos;t turn that into rules, so nothing changed.
            </p>
          )}
          {result.notes.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
              {result.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            {result.limit == null
              ? `${result.used.toLocaleString("en-IN")} AI segment drafts used this month`
              : `${result.used.toLocaleString("en-IN")} of ${result.limit.toLocaleString("en-IN")} AI segment drafts used this month`}
          </p>
        </div>
      )}
    </div>
  )
}
