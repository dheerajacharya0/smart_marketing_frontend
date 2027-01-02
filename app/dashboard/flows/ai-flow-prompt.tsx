"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2, Sparkles } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useFormDraft, useFormDraftIds, useKeepForm } from "@/hooks/use-form-draft"
import { queryKeys, useEntitlementUsage } from "@/hooks/use-queries"
import { useStillHere } from "@/hooks/use-still-here"
import { getErrorMessage, getErrorStatus } from "@/lib/errors"
import { leaveFlowAiDraft } from "@/lib/flow-ai-draft"
import { flowAskDraftId, flowDraftId, readFormDraft } from "@/lib/form-drafts"
import { draftFlowWithAi, getActiveWhatsappPhoneNumberId, getUserDataFromCookie, isPlanLimitError, type WhatsappContext } from "@/services/api"

/** Same limits as the backend. */
const MIN_CHARS = 10
export const MAX_FLOW_PROMPT_CHARS = 1500

const EXAMPLES = [
  {
    label: "Salon booking",
    text: "Ask which service they want: haircut, colour or facial. Then ask for the day and time, and their name. Thank them and hand over to my team to confirm.",
  },
  {
    label: "Shop orders",
    text: "Offer three choices: track an order, return an item, or ask a question. For tracking and returns, ask for the order number first. Then hand over to my team.",
  },
  {
    label: "Course enquiry",
    text: "Ask which course they are interested in and whether they prefer morning or evening classes. Ask for their name, then hand over to my team.",
  },
  {
    label: "Home repairs",
    text: "Ask what needs fixing, the area they live in and if it is urgent. Hand urgent ones to my team right away. Tell the others we will reply soon.",
  },
]

const BUSY = new Set([408, 429, 503, 504])

function failure(err: unknown): string {
  const status = getErrorStatus(err)
  if (status !== undefined && BUSY.has(status)) return "The AI is busy. Try again in a minute."
  const message = getErrorMessage(err)
  // The AI service's own errors also arrive as 502, in words that are not for an owner.
  if (status === 502 && !message.startsWith("The AI")) {
    return "The AI couldn't build a working chatbot from this. Try again, or describe it in simpler steps."
  }
  return message || "The AI couldn't build the chatbot. Try again."
}

/** "Describe your chatbot": the AI writes one and the builder opens it. Nothing is saved. */
export function AiFlowPrompt({ context }: { context: WhatsappContext }) {
  const { accountId, phoneNumberId } = context
  const router = useRouter()
  const queryClient = useQueryClient()
  const stillHere = useStillHere()
  const { data: usage } = useEntitlementUsage(accountId)
  const replaces = useFormDraftIds().has(flowDraftId(phoneNumberId))

  const kept = useFormDraft(flowAskDraftId(phoneNumberId), { prompt: "" })
  const [prompt, setPrompt] = useState(kept.saved?.prompt ?? "")
  useKeepForm(kept, { prompt })

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string; upgrade: boolean } | null>(null)
  const [notes, setNotes] = useState<string[] | null>(null)

  // A backend from before this feature doesn't send the allowance.
  const limit = usage?.limits.aiFlowDraftsPerMonth
  if (usage && limit === undefined) return null
  const used = usage?.usage.aiFlowDraftsThisMonth ?? 0
  const usedUp = typeof limit === "number" && used >= limit

  const text = prompt.trim()
  const tooLong = text.length > MAX_FLOW_PROMPT_CHARS
  const ready = !busy && !usedUp && text.length >= MIN_CHARS && !tooLong

  const run = async () => {
    if (!ready) return
    setBusy(true)
    setError(null)
    setNotes(null)
    try {
      const draft = await draftFlowWithAi(accountId, text)
      if (!draft.flow) {
        setNotes(draft.notes)
        setBusy(false)
        return
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.entitlementUsage(accountId) })
      const href = `/dashboard/flows/new?ai=${leaveFlowAiDraft({ phoneNumberId, flow: draft.flow, notes: draft.notes })}`
      // Still busy until the builder is there: a second tap would spend another draft.
      if (stillHere()) router.push(href)
      else announce(href, phoneNumberId)
    } catch (err) {
      setError({ message: failure(err), upgrade: isPlanLimitError(err) })
      setBusy(false)
    }
  }

  return (
    <form
      className="mt-6 w-full space-y-3 rounded-lg bg-card p-4 text-left shadow-xs"
      aria-busy={busy}
      onSubmit={(e) => {
        e.preventDefault()
        void run()
      }}
    >
      <Label htmlFor="ai-flow-prompt" className="flex items-center gap-1.5 text-base font-medium">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden /> Describe your chatbot
      </Label>
      <Textarea
        id="ai-flow-prompt"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            void run()
          }
        }}
        rows={4}
        placeholder="Ask for their name, the date and how many people, then hand over to my team"
        aria-describedby="ai-flow-hint"
        readOnly={busy}
      />

      {!busy && (!text || EXAMPLES.some((e) => e.text === prompt)) && (
        <ul aria-label="Example descriptions" className="flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <li key={example.label}>
              <button
                type="button"
                aria-pressed={prompt === example.text}
                onClick={() => setPrompt(example.text)}
                className="focus-ring inline-flex h-11 items-center rounded-full border border-border px-4 text-sm text-foreground-secondary transition-colors duration-fast hover:bg-accent aria-pressed:border-primary aria-pressed:text-foreground sm:h-9"
              >
                {example.label}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="submit" className="h-11 sm:h-10" disabled={!ready}>
          {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {busy ? "Building…" : "Build it with AI"}
        </Button>
        {typeof limit === "number" && (
          <span className="text-sm tabular-nums text-muted-foreground">
            {used.toLocaleString("en-IN")} of {limit.toLocaleString("en-IN")} used this month
          </span>
        )}
      </div>

      <p id="ai-flow-hint" role="status" className={`text-sm ${tooLong ? "text-destructive" : "text-muted-foreground"}`}>
        {busy
          ? "Writing your chatbot. This can take up to a minute."
          : tooLong
            ? `${text.length.toLocaleString("en-IN")} characters. The most is ${MAX_FLOW_PROMPT_CHARS.toLocaleString("en-IN")}.`
            : text && text.length < MIN_CHARS
              ? "Say a little more: what it should ask, and what happens after."
              : `You check and change it before anything is saved.${replaces ? " It takes the place of your unfinished chatbot." : ""}`}
      </p>

      {(error || usedUp) && !busy && (
        <p role="alert" className="text-sm text-destructive">
          {error?.message ?? "You have used all your AI chatbot drafts for this month."}{" "}
          {(error?.upgrade || usedUp) && (
            <Link href="/dashboard/settings/plan" className="focus-ring rounded-sm font-medium underline">
              View plans
            </Link>
          )}
        </p>
      )}

      {notes && (
        <div role="alert" className="space-y-1 text-sm">
          <p className="font-medium">The AI couldn&apos;t make a chatbot from that.</p>
          {notes.length > 0 ? (
            <ul className="list-disc space-y-0.5 break-words pl-5 text-foreground-secondary">
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          ) : (
            <p className="text-foreground-secondary">Say what it should ask, and what happens after.</p>
          )}
        </div>
      )}
    </form>
  )
}

/** It was finished after the person left the page. It has been counted, so it is offered, not lost. */
function announce(href: string, phoneNumberId: string) {
  const now = getActiveWhatsappPhoneNumberId()
  if (now && now !== phoneNumberId) return
  const replaces = readFormDraft(getUserDataFromCookie()?.id, flowDraftId(phoneNumberId)) !== null
  toast(
    (t) => (
      <span className="flex items-center gap-3">
        <span>Your chatbot is ready to check.{replaces && " It takes the place of your unfinished one."}</span>
        <Link href={href} onClick={() => toast.dismiss(t.id)} className="focus-ring shrink-0 rounded-sm font-medium underline">
          Open it
        </Link>
      </span>
    ),
    { duration: 20_000 },
  )
}
