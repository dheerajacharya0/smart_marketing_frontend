"use client"

import { useMemo, useState } from "react"
import { Loader2, Send } from "lucide-react"
import { toast } from "react-hot-toast"

import { ConversationChargeNote } from "@/components/cost-estimate"
import { TemplateHeaderMediaField } from "@/components/template-header-media-field"
import { TemplateMessagePreview } from "@/components/template-message-preview"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { TemplateInputsFields } from "@/components/whatsapp/template-inputs"
import { templateKey, templateOfKey } from "@/lib/template-choice"
import { getErrorMessage } from "@/lib/errors"
import {
  EMPTY_TEMPLATE_INPUTS,
  buildDirectSendComponents,
  fitTemplateInputs,
  previewValues,
  templateInputProblems,
  templateSpec,
  type TemplateInputValues,
} from "@/lib/template-spec"
import { handleFacebookError } from "@/services/facebook-error-handler"
import { sendWhatsappTemplate, type TemplateHeaderMedia, type WhatsappTemplate } from "@/services/api"

/** Pick an approved template, see it as the customer will, fill it in and send. */
export function TemplateDialog({
  open,
  onOpenChange,
  templates,
  accountId,
  phoneNumberId,
  to,
  onSent,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Approved ones only. */
  templates: WhatsappTemplate[]
  accountId: string
  phoneNumberId: string
  to: string
  onSent: () => void
}) {
  const [key, setKey] = useState("")
  const [inputs, setInputs] = useState<TemplateInputValues>(EMPTY_TEMPLATE_INPUTS)
  const [media, setMedia] = useState<TemplateHeaderMedia | undefined>(undefined)
  const [sending, setSending] = useState(false)

  const template = templateOfKey(templates, key)
  const spec = useMemo(() => templateSpec(template), [template])
  const problem = template ? (templateInputProblems(spec, inputs, media)[0] ?? null) : null

  const pick = (next: string) => {
    setKey(next)
    setInputs(fitTemplateInputs(templateSpec(templateOfKey(templates, next)), {}))
    setMedia(undefined)
  }

  const send = async () => {
    if (!template) return
    if (problem) {
      toast.error(problem)
      return
    }
    setSending(true)
    try {
      await sendWhatsappTemplate({
        accountId,
        phoneNumberId,
        to,
        templateName: template.name,
        languageCode: template.language ?? "en_US",
        components: buildDirectSendComponents(spec, inputs, media),
      })
      toast.success("Template sent")
      pick("")
      onOpenChange(false)
      onSent()
    } catch (err) {
      if (!handleFacebookError(err)) toast.error(getErrorMessage(err) || "Failed to send template")
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(now) => !sending && onOpenChange(now)}>
      <DialogContent className="max-h-[88dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Send a template</DialogTitle>
          <DialogDescription>Approved by Meta, so it can be sent at any time.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Select value={key} onValueChange={pick}>
            <SelectTrigger className="h-11" aria-label="Template">
              <SelectValue placeholder="Choose a template" />
            </SelectTrigger>
            <SelectContent>
              {templates.map((t) => (
                <SelectItem key={templateKey(t)} value={templateKey(t)}>
                  {t.name} ({t.language})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {template && (
            <>
              <TemplateMessagePreview template={template} values={previewValues(spec, inputs)} />
              {spec.header.kind === "media" && (
                <TemplateHeaderMediaField
                  key={key}
                  format={spec.header.format}
                  value={media}
                  onChange={setMedia}
                  accountId={accountId}
                  phoneNumberId={phoneNumberId}
                />
              )}
              <TemplateInputsFields
                spec={spec}
                values={inputs}
                onChange={setInputs}
                // One known recipient: values are typed as they should arrive.
                allowTokens={false}
                idPrefix="chat-template"
              />
              {/* Not softened while the reply window is open: that window is
                  free for free-form replies, not for templates. */}
              <ConversationChargeNote category={template.category} />
            </>
          )}
        </div>
        <DialogFooter>
          <Button className="h-11" onClick={send} disabled={!template || sending || !!problem}>
            {sending ? <Loader2 className="animate-spin" /> : <Send />} Send template
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
