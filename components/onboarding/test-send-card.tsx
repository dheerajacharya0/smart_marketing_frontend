"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { PhoneNumberInput } from "@/components/phone-number-input"
import { ConversationChargeNote } from "@/components/cost-estimate"
import { TemplateMessagePreview } from "@/components/template-message-preview"
import { EMPTY_TEMPLATE_INPUTS, previewValues, templateSpec } from "@/lib/template-spec"
import { SectionTitle, StatusNote, StepCard } from "@/components/onboarding/onboarding-ui"
import { queryKeys, useWabaHealth, useWhatsappTemplates } from "@/hooks/use-queries"
import { getWabaHealth, sendWhatsappTemplate } from "@/services/api"
import { getErrorMessage, getFieldError } from "@/lib/errors"
import { checkRecipient } from "@/lib/phone-number"
import { isBusinessNumber, pickTestTemplate } from "@/lib/test-send"

/**
 * The last step of onboarding: send one approved template to the person's own
 * phone, so setup ends with a message they can see arrive rather than a
 * checkmark. It also surfaces a missing card or other Meta block now, before
 * the first campaign.
 */
export function TestSendCard({
  accountId,
  wabaId,
  phoneNumberId,
  businessNumber,
}: {
  /** Our account id (the route param). */
  accountId: string
  /** Meta's WhatsApp Business account id, for the template list. */
  wabaId: string
  phoneNumberId: string
  /** The number just connected, to stop a send to itself. */
  businessNumber: string | null | undefined
}) {
  const queryClient = useQueryClient()
  const [recipient, setRecipient] = useState("")
  const [recipientError, setRecipientError] = useState<string | null>(null)
  const [sendError, setSendError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [isSending, setIsSending] = useState(false)
  const sendingRef = useRef(false)

  const { data: templates, isLoading: templatesLoading, isError: templatesFailed } = useWhatsappTemplates(
    accountId,
    wabaId,
  )
  const template = pickTestTemplate(templates)

  const { data: health } = useWabaHealth(accountId)
  const blocked = Boolean(health?.some((n) => n.phoneNumberId === phoneNumberId && n.status === "BLOCKED"))

  const handleSend = async () => {
    setRecipientError(null)
    setSendError(null)
    const check = checkRecipient(recipient)
    if (!check.valid) {
      setRecipientError(check.message ?? "Not a valid WhatsApp number.")
      return
    }
    if (isBusinessNumber(check.digits, businessNumber)) {
      setRecipientError("Use your personal WhatsApp number. The number you just connected can't message itself.")
      return
    }
    if (!template) return
    // A second click before the re-render disables the button would send (and
    // bill) the message twice.
    if (sendingRef.current) return
    sendingRef.current = true

    setIsSending(true)
    try {
      await sendWhatsappTemplate({
        accountId,
        phoneNumberId,
        to: check.digits,
        templateName: template.name,
        languageCode: template.language ?? "en_US",
      })
      setSentTo(recipient)
    } catch (err) {
      const toError = getFieldError(err, "to")
      if (toError) setRecipientError(toError)
      else setSendError(getErrorMessage(err) || "The test message couldn't be sent.")
      // A refusal is often Meta's block (no card, business not verified): ask
      // Meta again, not our stored read (minutes old), so the banner above
      // names the cause now. Best-effort; the error above already shows.
      getWabaHealth(accountId, true)
        .then((fresh) => queryClient.setQueryData(queryKeys.wabaHealth(accountId), fresh))
        .catch(() => undefined)
    } finally {
      sendingRef.current = false
      setIsSending(false)
    }
  }

  return (
    <StepCard>
      <SectionTitle
        title="Send yourself a test message"
        description="Check that messages reach a real phone before you message customers."
      />

      {templatesLoading ? (
        <div className="flex items-center py-2 text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading your templates…
        </div>
      ) : templatesFailed ? (
        <StatusNote tone="warning" title="Couldn't load your templates">
          Try again in a moment, or send a test later from your inbox.
        </StatusNote>
      ) : !template ? (
        <StatusNote
          tone="info"
          title="No template ready to send yet"
          action={
            <Button variant="outline" size="sm" asChild>
              <Link href={`/dashboard/whatsapp/${accountId}/templates?wabaId=${wabaId}`}>Create a template</Link>
            </Button>
          }
        >
          A test needs an approved template with nothing to fill in. Once Meta approves one, you can send it from
          your inbox.
        </StatusNote>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="test-send-recipient">Your WhatsApp number</Label>
            <PhoneNumberInput
              id="test-send-recipient"
              value={recipient}
              onChange={(value) => {
                setRecipient(value)
                setRecipientError(null)
                setSendError(null)
              }}
              error={recipientError}
              disabled={isSending}
            />
            <p className="text-xs text-muted-foreground">
              We&apos;ll send the <span className="font-medium text-foreground">{template.name}</span> template.
            </p>
            {/* Not always Meta's sample: show what will actually arrive. */}
            <TemplateMessagePreview
              template={template}
              values={previewValues(templateSpec(template), EMPTY_TEMPLATE_INPUTS)}
            />
            <ConversationChargeNote category={template.category} />
          </div>

          {blocked ? (
            <StatusNote tone="warning" title="Fix the Meta problem above first">
              Meta is blocking this number, so a test message wouldn&apos;t arrive.
            </StatusNote>
          ) : null}

          {sendError ? (
            <StatusNote tone="error" title="Test message not sent">
              {sendError}
            </StatusNote>
          ) : null}

          {sentTo && !sendError ? (
            <StatusNote
              tone="success"
              title="Sent"
              action={
                <Button variant="outline" size="sm" asChild>
                  <Link href="/dashboard/chat">Open inbox</Link>
                </Button>
              }
            >
              Meta accepted the message for {sentTo}. It should arrive in a few seconds. Reply to it and your reply
              shows up in your inbox. If it doesn&apos;t arrive, the inbox shows why.
            </StatusNote>
          ) : null}

          <div className="flex justify-end">
            <Button
              onClick={handleSend}
              disabled={isSending || blocked || !recipient.trim()}
              className="w-full sm:w-auto"
            >
              {isSending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sending…
                </>
              ) : (
                <>
                  <Send className="mr-2 h-4 w-4" /> {sentTo ? "Send again" : "Send test message"}
                </>
              )}
            </Button>
          </div>
        </div>
      )}
    </StepCard>
  )
}
