"use client"

import { use, useMemo } from "react"
import Link from "next/link"
import { Loader2, MessageSquare, MoreVertical, Pencil } from "lucide-react"
import { ChatAvatar } from "@/components/chat/chat-row"
import { ConsentBadge } from "@/components/contacts/consent-badge"
import { CustomerThread } from "@/components/customer/customer-thread"
import { DetailFacts, DetailHeader, DetailMissing, DetailPane, DetailSection, DetailSkeleton } from "@/components/detail-pane"
import { Explain } from "@/components/explain"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useAccountId } from "@/hooks/use-account-id"
import { useContact, useConversations } from "@/hooks/use-queries"
import { OPT_IN_SOURCE_LABELS, consentState, formatOptTimestamp, optedOutViaStop } from "@/lib/contact-consent"
import { contactLabel, realName } from "@/lib/contact-name"
import { isGone } from "@/lib/errors"
import type { Contact } from "@/services/api"
import { LoadFailed } from "@/components/load-failed"
import { useContactActions } from "../use-contact-actions"
import { ReachabilityCard } from "./reachability-card"

const BACK = { back: "/dashboard/contacts", backLabel: "Back to customers" }

/**
 * Everything known about one person, laid out as WhatsApp's contact info: who
 * they are, their labels, the consent you hold, and what has happened so far.
 */
export default function ContactProfilePage({ params }: { params: Promise<{ contactId: string }> }) {
  const { contactId } = use(params)
  const { accountId, resolved, error: accountError, retry: retryAccount } = useAccountId()
  const contact = useContact(accountId, contactId)
  const conversations = useConversations(accountId)
  const actions = useContactActions(accountId)

  // There is no conversation-by-contact endpoint: match the threads on the number.
  const conversation = useMemo(
    () => (contact.data ? (conversations.data ?? []).find((c) => c.contactWaId === contact.data.waId) : undefined),
    [conversations.data, contact.data],
  )

  if (contact.isLoading || !resolved) return <DetailSkeleton label="Loading customer…" />

  if (!contact.data || isGone(contact.error)) {
    // A 404 is an id that isn't on this account. Anything else says nothing about whether they exist.
    const failed = accountError || (contact.isError && !isGone(contact.error))
    return (
      <DetailMissing
        {...BACK}
        title="Customer"
        failed={failed ? "Couldn't load this customer." : null}
        onRetry={() => void (accountId ? contact.refetch() : retryAccount())}
      >
        {accountId ? "This customer doesn't exist, or belongs to a different account." : "Link a WhatsApp account to see your customers."}
      </DetailMissing>
    )
  }

  const person = contact.data
  const name = contactLabel(person.name, person.waId)
  const attributes = Object.entries(person.attributes ?? {})
  const busy = actions.busyId === person.id

  return (
    <DetailPane
      header={
        <DetailHeader
          {...BACK}
          title="Customer info"
          titleBelow
          actions={
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="More for this customer" disabled={busy}>
                  {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <MoreVertical className="h-5 w-5" />}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                {actions.menu(person)}
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />
      }
    >
      <DetailSection>
        <div className="flex flex-col items-center text-center">
          <ChatAvatar name={name} className="h-24 w-24 [&>span]:text-3xl [&>span]:font-medium" />
          <h1 className="mt-3 max-w-full break-words text-xl font-medium">{name}</h1>
          {realName(person.name) && <p className="mt-0.5 tabular-nums text-foreground-secondary">+{person.waId}</p>}
          <div className="mt-4 flex gap-2">
            {conversation && (
              <Button className="h-11" asChild>
                <Link href={`/dashboard/chat/${conversation.id}`}>
                  <MessageSquare /> Open chat
                </Link>
              </Button>
            )}
            <Button variant="outline" className="h-11" onClick={() => actions.openForm(person)}>
              <Pencil /> Edit
            </Button>
          </div>
        </div>
      </DetailSection>

      <ReachabilityCard contact={person} accountId={accountId} />

      <DetailSection title="Labels">
        {person.tags?.length ? (
          <div className="flex flex-wrap gap-1.5">
            {person.tags.map((tag) => (
              <Badge key={tag} variant="outline" className="max-w-full">
                <span className="truncate">{tag}</span>
              </Badge>
            ))}
          </div>
        ) : (
          <p className="text-sm text-foreground-secondary">None yet. Labels let you message part of your list.</p>
        )}
      </DetailSection>

      <DetailSection title="Consent" aside={<ConsentBadge contact={person} />}>
        <Consent person={person} />
      </DetailSection>

      <DetailSection title="Details">
        <DetailFacts facts={[...attributes, ["Added", formatOptTimestamp(person.createdAt) ?? "-"]]} />
        {attributes.length === 0 && (
          <p className="mt-3 text-sm text-foreground-secondary">
            Add <Explain term="attribute">attributes</Explain>, like a city, to filter by them and use them in messages.
          </p>
        )}
      </DetailSection>

      <DetailSection title="So far" description="Messages, campaigns, payments and notes, newest first.">
        {conversations.isError && !conversations.data && (
          <LoadFailed
            className="py-3"
            message="Couldn't load their messages and notes."
            onRetry={() => void conversations.refetch()}
          />
        )}
        {accountId && !conversations.isLoading && (
          <CustomerThread
            key={person.id}
            accountId={accountId}
            contact={person}
            conversationId={conversation?.id}
            phoneNumberId={conversation?.phoneNumberId}
          />
        )}
      </DetailSection>
      {actions.dialogs}
    </DetailPane>
  )
}

/** How and when they agreed, or what their silence or their no means for sending. */
function Consent({ person }: { person: Contact }) {
  const state = consentState(person)
  if (state === "in") {
    return (
      <DetailFacts
        facts={[
          ["How", person.optInSource ? (OPT_IN_SOURCE_LABELS[person.optInSource] ?? person.optInSource) : "Not recorded"],
          ["When", formatOptTimestamp(person.optedInAt) ?? "Not recorded"],
        ]}
      />
    )
  }
  if (state === "none") {
    return (
      <p className="text-sm text-foreground-secondary">
        Broadcasts reach this customer. Drip sequences don&apos;t until you record an opt-in.
      </p>
    )
  }
  return (
    <>
      <DetailFacts facts={[["When", formatOptTimestamp(person.optedOutAt) ?? "Not recorded"]]} />
      {optedOutViaStop(person) ? (
        <p className="mt-3 rounded-md bg-warning-soft p-3 text-sm text-warning">
          They unsubscribed by texting STOP. Don&apos;t opt them back in unless they ask you to. Messaging someone who opted
          out is the fastest way to damage your number&apos;s quality rating.
        </p>
      ) : (
        <p className="mt-3 text-sm text-foreground-secondary">Campaigns and drips skip this customer automatically.</p>
      )}
    </>
  )
}
