"use client"

import { useEffect, useRef, useState } from "react"
import { AlertTriangle, Loader2, Sparkles } from "lucide-react"
import { toast } from "react-hot-toast"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { getErrorMessage } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import type { TemplateComponent } from "@/lib/whatsapp-template"
import {
  suggestTemplateFix,
  updateWhatsappTemplate,
  type TemplateFix,
  type WhatsappTemplate,
} from "@/services/api"
import { bodyWithExamples } from "./template-card"

interface Props {
  /** The rejected template to fix; null closes the dialog. */
  template: WhatsappTemplate | null
  accountId: string
  onClose: () => void
  /** The fix went to Meta for review. */
  onResubmitted: () => void
  /** Open the editor on the template with the fix in place, not submitted. */
  onEditFirst: (fixed: WhatsappTemplate) => void
}

const categoryName = (c: string) => c.charAt(0) + c.slice(1).toLowerCase()

/**
 * Whether the AI can suggest a fix: a rejected template of ours with
 * {{1}}-style variables. Authentication templates have Meta's fixed text, and
 * named variables are edited by hand; the backend refuses both.
 */
export function canSuggestFix(t: WhatsappTemplate): boolean {
  if (t.status !== "REJECTED" || !t.id || t.category === "AUTHENTICATION") return false
  const body = t.components?.find((c) => c.type === "BODY")
  const example = body?.example as { body_text_named_params?: unknown } | undefined
  return !Array.isArray(example?.body_text_named_params)
}

/**
 * The AI's fix for a rejected template: why Meta most likely rejected it,
 * the message before and after, and what changed. The owner resubmits it as
 * it is, or opens it in the editor first. Asking costs one AI draft.
 */
export function TemplateFixDialog({ template, accountId, onClose, onResubmitted, onEditFirst }: Props) {
  const [fix, setFix] = useState<TemplateFix | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // The template, as its text stands, that the owner asked to fix without
  // leaving its category (a Utility template not moved to Marketing): a
  // separate ask, another AI draft. Held by id and text, so it never carries
  // over to another template, or to this one edited and rejected again.
  const [keepFor, setKeepFor] = useState<string | null>(null)
  // Each ask costs an AI draft: a fix already shown on this page is shown
  // again when the dialog reopens, not asked for again.
  const fixes = useRef(new Map<string, TemplateFix>())
  // Closed and reopened while still asking: the same ask is waited for.
  const asking = useRef(new Map<string, Promise<TemplateFix>>())
  const templateId = template?.id ?? null
  // The template as it is now: rejected again after an edit, it needs a new fix.
  const textKey = template ? `${template.id}|${JSON.stringify(template.components ?? [])}` : null
  const keepCategory = textKey !== null && keepFor === textKey
  const setKeepCategory = (keep: boolean) => setKeepFor(keep ? textKey : null)
  const cacheKey = textKey ? `${keepCategory ? "keep" : "any"}|${textKey}` : null

  useEffect(() => {
    setFix(null)
    setError(null)
    if (!templateId || !cacheKey) return
    const known = fixes.current.get(cacheKey)
    if (known) {
      setFix(known)
      setLoading(false)
      return
    }
    // A fix that arrives after the dialog moved on to another template, or
    // closed, is dropped.
    let current = true
    setLoading(true)
    let request = asking.current.get(cacheKey)
    if (!request) {
      request = suggestTemplateFix(templateId, accountId, keepCategory)
      asking.current.set(cacheKey, request)
      const key = cacheKey
      request
        .then((result) => fixes.current.set(key, result))
        .catch(() => undefined)
        .finally(() => asking.current.delete(key))
    }
    request
      .then((result) => {
        if (current) setFix(result)
      })
      .catch((err) => {
        if (!current) return
        setError(getErrorMessage(err) || "Couldn't get a fix for this template.")
        toastActionError(err, "Couldn't get a fix for this template")
      })
      .finally(() => current && setLoading(false))
    return () => {
      current = false
    }
  }, [templateId, cacheKey, accountId, attempt, keepCategory])

  const fixedTemplate = (f: TemplateFix): WhatsappTemplate => ({
    ...(template as WhatsappTemplate),
    category: f.fixed.category,
    components: f.components,
  })

  const resubmit = async () => {
    if (!template?.id || !fix || submitting) return
    setSubmitting(true)
    try {
      await updateWhatsappTemplate(template.id, {
        accountId,
        category: fix.fixed.category,
        components: fix.components,
      })
      toast.success("Fixed template sent to Meta for review")
      // Both asks were for the rejected text, which is now gone from Meta.
      if (textKey) {
        fixes.current.delete(`keep|${textKey}`)
        fixes.current.delete(`any|${textKey}`)
      }
      setKeepFor(null)
      onResubmitted()
    } catch (err) {
      toastActionError(err, "Couldn't resubmit the template")
    } finally {
      setSubmitting(false)
    }
  }

  const originalBody: TemplateComponent | undefined = fix
    ? { type: "BODY", text: fix.original.body, example: { body_text: [fix.original.examples] } }
    : undefined
  const fixedBody = fix?.components.find((c) => c.type === "BODY")
  const categoryChanged = fix ? fix.fixed.category !== fix.original.category : false
  // A fix that still breaks a hard rule would only be rejected again.
  const blocked = fix?.compliance.riskLevel === "high"
  const canResubmit = Boolean(fix?.fixable && fix.changed) && !blocked && !submitting

  return (
    <Dialog open={template !== null} onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden />
            Fix with AI
          </DialogTitle>
          <DialogDescription>
            <span className="font-mono">{template?.name}</span>. Nothing is sent to Meta until you resubmit.
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground" role="status">
            <Loader2 className="h-4 w-4 animate-spin" />
            Reading why Meta rejected it and writing a fix…
          </div>
        )}

        {!loading && error && (
          <div className="space-y-3 py-4 text-sm">
            <p className="text-destructive">{error}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </Button>
              {keepCategory && (
                // The first fix is still known: back to it costs nothing.
                <Button variant="ghost" size="sm" onClick={() => setKeepCategory(false)}>
                  Back to the first fix
                </Button>
              )}
            </div>
          </div>
        )}

        {!loading && fix && (
          <div className="space-y-4 text-sm">
            <div className="space-y-1">
              <p className="font-medium">Why Meta rejected it</p>
              <p className="text-muted-foreground">{fix.explanation || fix.reasonText}</p>
            </div>

            {fix.categoryBlocked ? (
              <div className="space-y-2 rounded-md border border-warning/30 bg-warning-soft p-3 text-warning">
                <p>
                  This one can&apos;t stay {categoryName(fix.original.category)}:{" "}
                  {fix.original.category === "UTILITY"
                    ? "without the promotion there's nothing left for it to say, so "
                    : ""}
                  Meta will only approve it as {categoryName(fix.neededCategory ?? "MARKETING")}.
                </p>
                <Button variant="outline" size="sm" onClick={() => setKeepCategory(false)}>
                  Show the {categoryName(fix.neededCategory ?? "MARKETING")} fix
                </Button>
              </div>
            ) : !fix.fixable ? (
              <div className="flex gap-2 rounded-md border border-destructive/30 bg-destructive-soft p-3 text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>Rewording can&apos;t fix this one: WhatsApp doesn&apos;t allow this kind of message.</p>
              </div>
            ) : !fix.changed ? (
              <p className="rounded-md border border-border-subtle p-3 text-muted-foreground">
                The AI found nothing to change in the text. The problem may be the header or a button: open it
                in the editor to check them.
              </p>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Rejected</p>
                    <p className="whitespace-pre-wrap break-words rounded-md border border-border-subtle bg-muted/40 p-3 line-through decoration-destructive/40">
                      {bodyWithExamples(originalBody)}
                    </p>
                    {fix.original.footer && (
                      <p className="text-xs text-muted-foreground">{fix.original.footer}</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Fixed</p>
                    <p
                      className="whitespace-pre-wrap break-words rounded-md border border-success/30 bg-success-soft/40 p-3"
                      data-testid="fixed-body"
                    >
                      {bodyWithExamples(fixedBody)}
                    </p>
                    {fix.fixed.footer && <p className="text-xs text-muted-foreground">{fix.fixed.footer}</p>}
                  </div>
                </div>

                {categoryChanged && (
                  <p className="flex flex-wrap items-center gap-1.5">
                    Category:
                    <Badge variant="outline">{categoryName(fix.original.category)}</Badge>→
                    <Badge variant="outline">{categoryName(fix.fixed.category)}</Badge>
                    {fix.fixed.category === "MARKETING" && (
                      <span className="text-xs text-muted-foreground">Marketing messages cost more to send.</span>
                    )}
                  </p>
                )}
                {categoryChanged && !keepCategory && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setKeepCategory(true)}
                      disabled={submitting}
                    >
                      Keep as {categoryName(fix.original.category)}
                    </Button>
                    <span className="text-xs text-muted-foreground">Asks the AI again (uses 1 AI draft).</span>
                  </div>
                )}

                {fix.changes.length > 0 && (
                  <div className="space-y-1">
                    <p className="font-medium">What changed</p>
                    <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
                      {fix.changes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {fix.compliance.notes.length > 0 && (
                  <div className="flex gap-2 rounded-md border border-warning/30 bg-warning-soft p-3 text-warning">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <div>
                      <p className="font-medium">
                        {blocked ? "Fix these in the editor before resubmitting" : "Check before resubmitting"}
                      </p>
                      <ul className="list-disc pl-5">
                        {fix.compliance.notes.map((n, i) => (
                          <li key={i}>{n}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Close
          </Button>
          {fix && fix.fixable && (
            <Button variant="outline" onClick={() => onEditFirst(fixedTemplate(fix))} disabled={submitting}>
              Edit first
            </Button>
          )}
          {fix && fix.fixable && fix.changed && (
            <Button onClick={() => void resubmit()} disabled={!canResubmit}>
              {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Resubmit fixed version
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
