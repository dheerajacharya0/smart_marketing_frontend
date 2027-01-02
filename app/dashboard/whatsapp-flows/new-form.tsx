"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import { toast } from "react-hot-toast"
import { DetailHeader, DetailPane, DetailSection } from "@/components/detail-pane"
import { DraftNote } from "@/components/draft-note"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useFormDraft, useKeepForm } from "@/hooks/use-form-draft"
import { queryKeys } from "@/hooks/use-queries"
import { useStillHere } from "@/hooks/use-still-here"
import { getErrorMessage } from "@/lib/errors"
import { formDraftId } from "@/lib/form-drafts"
import { createWhatsappFlow, type WhatsappContext } from "@/services/api"

/**
 * Meta's own categories. Sent as given rather than validated against this list:
 * Meta adds categories without notice, and rejecting an unknown one here would
 * block a form Meta would have accepted.
 */
const CATEGORIES = [
  { value: "SIGN_UP", label: "Sign up" },
  { value: "SIGN_IN", label: "Sign in" },
  { value: "APPOINTMENT_BOOKING", label: "Appointment booking" },
  { value: "LEAD_GENERATION", label: "Lead generation" },
  { value: "CONTACT_US", label: "Contact us" },
  { value: "CUSTOMER_SUPPORT", label: "Customer support" },
  { value: "SURVEY", label: "Survey" },
  { value: "OTHER", label: "Other" },
]

const BLANK = { name: "", categories: ["LEAD_GENERATION"], definitionText: "", endpointUrl: "" }

export function NewForm({ context }: { context: WhatsappContext }) {
  const [discarded, setDiscarded] = useState(0)
  return <Builder key={discarded} context={context} onDiscarded={() => setDiscarded((n) => n + 1)} />
}

function Builder({ context, onDiscarded }: { context: WhatsappContext; onDiscarded: () => void }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const stillHere = useStillHere()
  const kept = useFormDraft(formDraftId(context.wabaId), BLANK)
  const [form, setForm] = useState(kept.saved ?? BLANK)
  useKeepForm(kept, form)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const change = (part: Partial<typeof BLANK>) => {
    setError(null)
    setForm((now) => ({ ...now, ...part }))
  }

  const create = async () => {
    setError(null)
    if (!form.name.trim()) return setError("Give the form a name")
    if (form.categories.length === 0) return setError("Pick at least one category")
    // Read here so a typo is caught before the round trip, with the place it
    // is at: Meta's own error for malformed JSON names neither.
    let definition: Record<string, unknown> | undefined
    if (form.definitionText.trim()) {
      try {
        definition = JSON.parse(form.definitionText)
      } catch (err) {
        return setError(`That JSON doesn't parse: ${(err as Error).message}`)
      }
    }
    setSaving(true)
    try {
      const made = await createWhatsappFlow({
        accountId: context.accountId,
        wabaId: context.wabaId,
        name: form.name.trim(),
        categories: form.categories,
        ...(definition ? { definition } : {}),
        ...(form.endpointUrl.trim() ? { endpointUrl: form.endpointUrl.trim() } : {}),
      })
      toast.success("Form created as a draft")
      kept.forget(form)
      void queryClient.invalidateQueries({ queryKey: queryKeys.whatsappFlows(context.accountId) })
      if (stillHere()) router.push(`/dashboard/whatsapp-flows/${made.id}`)
    } catch (err) {
      // Only now: once it is saved, the button stays off until the next page is there.
      setSaving(false)
      setError(getErrorMessage(err) || "Meta rejected this form")
    }
  }

  return (
    <DetailPane
      header={
        <DetailHeader
          back="/dashboard/whatsapp-flows"
          backLabel="Back to forms"
          title="New form"
          line="A draft, until you publish it to Meta"
          actions={
            <Button className="h-11 shrink-0 sm:h-10" onClick={() => void create()} disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              Create draft
            </Button>
          }
        />
      }
    >
      {kept.saved && (
        <DraftNote
          outdated={false}
          onDiscard={() => {
            kept.discard()
            onDiscarded()
          }}
        />
      )}
      {error && (
        <DetailSection className="py-3">
          <p role="alert" className="break-words text-sm text-destructive">
            {error}
          </p>
        </DetailSection>
      )}

      <DetailSection>
        <div className="grid gap-2">
          <Label htmlFor="form-name">Name</Label>
          <Input id="form-name" maxLength={200} value={form.name} onChange={(e) => change({ name: e.target.value })} placeholder="Appointment booking" />
          <p className="text-xs text-muted-foreground">For you and Meta. The customer never sees it.</p>
        </div>
      </DetailSection>

      <DetailSection title="What it is for" description="Pick what it really does. Meta reviews it by this.">
        <div className="grid gap-x-4 sm:grid-cols-2">
          {CATEGORIES.map(({ value, label }) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 text-base sm:min-h-9">
              <Checkbox
                checked={form.categories.includes(value)}
                onCheckedChange={() =>
                  change({
                    categories: form.categories.includes(value)
                      ? form.categories.filter((c) => c !== value)
                      : [...form.categories, value],
                  })
                }
              />
              {label}
            </label>
          ))}
        </div>
      </DetailSection>

      <DetailSection>
        <div className="grid gap-2">
          <Label htmlFor="form-definition">Design (Flow JSON, optional)</Label>
          <Textarea
            id="form-definition"
            value={form.definitionText}
            onChange={(e) => change({ definitionText: e.target.value })}
            rows={8}
            placeholder='{"version": "7.0", "screens": [...]}'
            className="font-mono md:text-xs"
          />
          <p className="text-xs text-muted-foreground">
            From Meta&apos;s Flow Builder or written by hand. You can leave it empty and add it on the form&apos;s page later.
          </p>
        </div>
      </DetailSection>

      <DetailSection>
        <div className="grid gap-2">
          <Label htmlFor="form-endpoint">Endpoint URL (optional)</Label>
          <Input
            id="form-endpoint"
            value={form.endpointUrl}
            onChange={(e) => change({ endpointUrl: e.target.value })}
            placeholder="https://your-server.example/whatsapp-flow"
          />
          <p className="text-xs text-muted-foreground">
            Only for a <code className="rounded bg-muted px-1">data_api</code> form, where Meta calls your server for each screen.
            It needs an encryption key on the phone number before it works.
          </p>
        </div>
      </DetailSection>
    </DetailPane>
  )
}
