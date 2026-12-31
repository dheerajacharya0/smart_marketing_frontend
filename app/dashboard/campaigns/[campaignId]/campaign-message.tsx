"use client"

import { DaySeparator } from "@/components/chat/message-bubble"
import { Tick } from "@/components/status-pill"
import { TemplateBubble } from "@/components/templates/template-bubble"
import { formatTime } from "@/lib/format-date"
import { getTemplateParamGroups } from "@/lib/whatsapp-template"
import type { Campaign, WhatsappTemplate } from "@/services/api"

type Sent = Pick<
  Campaign,
  | "templateName" | "templateParameters" | "headerText" | "status" | "scheduledAt" | "startedAt" | "createdAt"
  | "totalRecipients" | "sentCount" | "deliveredCount" | "readCount"
>

/** The campaign's message as it looks in the customer's chat, with the time and ticks it has earned. */
export function CampaignMessage({
  campaign,
  template,
  loading,
}: {
  campaign: Sent
  /** Undefined when it was deleted since, or couldn't be loaded. */
  template: WhatsappTemplate | undefined
  loading: boolean
}) {
  const at = campaign.startedAt || campaign.scheduledAt || campaign.createdAt

  const groups = template ? getTemplateParamGroups(template) : []
  const bodyTokens = groups.find((g) => g.type === "body")?.tokens ?? []
  const bodyValues = Object.fromEntries(bodyTokens.map((token, i) => [token, campaign.templateParameters?.[i] ?? ""]))
  const headerTokens = groups.find((g) => g.type === "header")?.tokens ?? []
  const headerValues = Object.fromEntries(headerTokens.map((token) => [token, campaign.headerText ?? ""]))

  // As in a WhatsApp group: two ticks once it reached everyone, blue once everyone read it.
  const all = campaign.sentCount
  const tick = all === 0 ? "queued" : campaign.readCount >= all ? "read" : campaign.deliveredCount >= all ? "delivered" : "sent"
  const tickMeans = {
    queued: "Not sent yet",
    sent: "Sent",
    delivered: "Delivered to everyone",
    read: "Read by everyone",
  }[tick]

  return (
    <div className="chat-thread-ground px-4 pb-6 pt-2 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <DaySeparator date={new Date(at)} />
        <div className="flex justify-end pr-2">
          <TemplateBubble
            components={template?.components ?? []}
            headerValues={headerValues}
            bodyValues={bodyValues}
            loading={loading}
            missing={
              <>
                Template: {campaign.templateName}
                <span className="mt-1 block text-xs text-foreground-secondary">Its words couldn&apos;t be loaded.</span>
              </>
            }
            foot={
              <>
                {formatTime(at)}
                <Tick state={tick} />
                <span className="sr-only">{tickMeans}</span>
              </>
            }
          />
        </div>
      </div>
    </div>
  )
}
