"use client"

import Link from "next/link"
import { Bot } from "lucide-react"

import { AiAutoReplyCard } from "@/components/automation/ai-auto-reply-card"
import { AiSheet } from "@/components/automation/ai-summary"
import { AiTagsCard } from "@/components/automation/ai-tags-card"
import { AiWeeklySummaryCard } from "@/components/automation/ai-weekly-summary-card"
import { DetailSection } from "@/components/detail-pane"
import { EmptyState } from "@/components/empty-state"
import { LoadFailed } from "@/components/load-failed"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useWhatsappPhoneNumbers } from "@/hooks/use-queries"

/**
 * Everything the AI does by itself, in one place: answering customers, tagging
 * chats, and the weekly email. Rules, chatbots and follow-ups that people set
 * up live under Automate.
 */
export default function AiAssistantPage() {
  const { active, error, pending, retry } = useActiveNumber()
  const accountId = active?.accountId ?? null
  const numbersQuery = useWhatsappPhoneNumbers(accountId)
  const registered = (Array.isArray(numbersQuery.data) ? numbersQuery.data : []).filter((n) => n.status === "registered")
  const number = registered.find((n) => n.phoneNumberId === active?.phoneNumberId)
  // Named only when there is more than one to confuse it with.
  const label = registered.length > 1 ? number?.displayPhoneNumber || number?.verifiedName || undefined : undefined

  return (
    <AiSheet accountId={accountId} phoneNumberId={active?.phoneNumberId}>
      {pending ? (
        <DetailSection>
          <div className="space-y-4" aria-busy aria-label="Loading AI settings">
            <Skeleton className="h-40 w-full rounded-lg" />
            <Skeleton className="h-28 w-full rounded-lg" />
          </div>
        </DetailSection>
      ) : active ? (
        <>
          <AiAutoReplyCard
            key={active.phoneNumberId}
            accountId={active.accountId}
            phoneNumberId={active.phoneNumberId}
            numberLabel={label}
          />
          <AiTagsCard
            key={`tags-${active.phoneNumberId}`}
            accountId={active.accountId}
            phoneNumberId={active.phoneNumberId}
            numberLabel={label}
          />
          <AiWeeklySummaryCard accountId={active.accountId} />
        </>
      ) : error ? (
        <DetailSection>
          <LoadFailed message="Couldn't load your WhatsApp number. The AI keeps working as you set it." onRetry={() => void retry()} />
        </DetailSection>
      ) : (
        <DetailSection>
          <EmptyState
            plain
            icon={Bot}
            title="Connect a WhatsApp number first"
            description="The AI answers on a number of yours, so it needs one to work with."
            action={
              <Button asChild>
                <Link href="/dashboard/whatsapp">Go to WhatsApp setup</Link>
              </Button>
            }
          />
        </DetailSection>
      )}
    </AiSheet>
  )
}
