"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronRight, Flag, Loader2, Mails, MoreVertical, Tag, UserPlus } from "lucide-react"
import { ChatScene, SceneNote, SceneTemplate } from "@/components/chat-scene"
import { DetailFacts, DetailHeader, DetailPane, DetailSection } from "@/components/detail-pane"
import { ListIcon } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { MetaBillingHoldBanner } from "@/components/meta-billing-hold-banner"
import { openGate } from "@/components/number-gates"
import { OnOffSection } from "@/components/on-off-section"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { useActiveNumber } from "@/hooks/use-active-number"
import { queryKeys, useDrip, useDripEnrollments, useDripPeople, useWhatsappTemplates } from "@/hooks/use-queries"
import { joinsWhen, waitingAtSteps, whenLabel } from "@/lib/drip-line"
import { cumulativeHours } from "@/lib/drip-utils"
import type { DripEnrollmentStatus, DripExitCondition, DripSequence } from "@/services/api"
import { useDripActions } from "../use-drip-actions"

const STATUSES: { status: DripEnrollmentStatus; label: string }[] = [
  { status: "active", label: "In it now" },
  { status: "completed", label: "Got every message" },
  { status: "stopped", label: "Stopped early" },
  { status: "cancelled", label: "Taken out by you" },
]

/** One request's worth. Past this the split per message would be a guess, so it isn't shown. */
const MOST = 100

function exitText(c: DripExitCondition): string {
  switch (c.type) {
    case "reply":
      return "they reply"
    case "button_click":
      return "they tap a button"
    case "tag_added":
      return `they get the label "${c.tag}"`
    case "tag_removed":
      return `they lose the label "${c.tag}"`
  }
}

/** One follow-up series: who joins, what they get when, and how people are doing. */
export default function DripPage() {
  const { dripId } = useParams<{ dripId: string }>()
  const queryClient = useQueryClient()
  const number = useActiveNumber()
  const accountId = number.active?.accountId
  const actions = useDripActions(accountId)
  const read = useDrip(accountId, dripId)
  const drip = read.data
  const gate = openGate({
    number,
    read: { data: drip, error: read.error, retry: read.refetch },
    thing: "series",
    meanwhile: "Everyone in it keeps getting their messages.",
    back: "/dashboard/drips",
    backLabel: "Back to follow-ups",
    title: "Follow-up",
  })
  if (gate || !drip || !accountId) return gate

  const busy = actions.busyId === drip.id

  return (
    <DetailPane
      header={
        <DetailHeader
          back="/dashboard/drips"
          backLabel="Back to follow-ups"
          picture={<ListIcon icon={Mails} className="h-10 w-10" />}
          title={drip.name}
          line={joinsWhen(drip)}
          actions={
            <>
              <Button className="h-11 shrink-0 px-3 sm:h-10 sm:px-4" onClick={() => actions.addPeople(drip)}>
                <UserPlus aria-hidden /> <span className="sr-only sm:not-sr-only">Add people</span>
              </Button>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="More for this follow-up" disabled={busy}>
                    {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <MoreVertical className="h-5 w-5" />}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-48">
                  {actions.menu(drip)}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />
      }
    >
      {drip.isActive && drip.heldReason === "meta_payment" && (
        <DetailSection>
          <MetaBillingHoldBanner
            subject="drip"
            accountId={accountId}
            wabaId={drip.wabaId}
            phoneNumberId={drip.phoneNumberId}
            onResolved={() => {
              void read.refetch()
              void queryClient.invalidateQueries({ queryKey: queryKeys.drips(accountId) })
            }}
          />
        </DetailSection>
      )}

      <Series drip={drip} accountId={accountId} />

      <OnOffSection
        on={drip.isActive}
        means={drip.isActive ? "New people can join and messages go out. Turn it off and people leave when their next message is due." : "Nothing is sent. People still in it leave when their next message is due."}
        disabled={busy}
        onChange={(on) => actions.turn(drip, on)}
      />

      <People dripId={drip.id} accountId={accountId} />

      {drip.description && (
        <DetailSection title="Description">
          <p className="break-words text-sm">{drip.description}</p>
        </DetailSection>
      )}
      {actions.dialogs}
    </DetailPane>
  )
}

/** The whole series as the chat a person who joins today would have. */
function Series({ drip, accountId }: { drip: DripSequence; accountId: string }) {
  const steps = drip.steps ?? []
  const exits = drip.exitConditions ?? []
  const { data: templates } = useWhatsappTemplates(accountId, drip.wabaId)
  const inIt = drip.enrollments?.active ?? 0
  const { data } = useDripEnrollments(inIt > 0 && inIt <= MOST ? accountId : null, drip.id, { status: "active", limit: MOST, offset: 0 })
  const waiting = data && data.total <= data.items.length ? waitingAtSteps(data.items, steps.length) : null

  return (
    <ChatScene label="What goes out" off={!drip.isActive}>
      <SceneNote icon={drip.triggerType === "tag" ? Tag : UserPlus}>{joinsWhen(drip)}</SceneNote>
      {steps.map((step, i) => (
        <div key={i} className="contents">
          <SceneNote>
            {whenLabel(cumulativeHours(steps, i))}
            {!!waiting?.[i] && <span className="font-medium text-success">, {waiting[i].toLocaleString()} waiting for this</span>}
          </SceneNote>
          <SceneTemplate
            name={step.templateName}
            language={step.templateLanguage}
            templates={templates}
            parameters={step.templateParameters}
            headerText={step.headerText}
          />
        </div>
      ))}
      <SceneNote icon={Flag}>
        {exits.length > 0 ? `Stops sooner if ${exits.map(exitText).join(", or ")}` : "Everyone gets every message, even if they reply"}
      </SceneNote>
    </ChatScene>
  )
}

function People({ dripId, accountId }: { dripId: string; accountId: string }) {
  const counts = useDripPeople(accountId, dripId)
  return (
    <DetailSection title="People">
      {counts.isError && !counts.data ? (
        <LoadFailed className="py-2" message="Couldn't count the people in this series." onRetry={() => void counts.refetch()} />
      ) : (
        <DetailFacts
          facts={STATUSES.map(({ status, label }) => [
            label,
            <span key={status} className="tabular-nums">
              {counts.data ? counts.data[status].toLocaleString() : <Skeleton className="h-5 w-8" />}
            </span>,
          ])}
        />
      )}
      <Link
        href={`/dashboard/drips/${dripId}/enrollments`}
        className="focus-ring -mx-2 mt-2 flex min-h-11 items-center justify-between gap-3 rounded-md px-2 text-base text-primary-emphasis hover:bg-accent"
      >
        See everyone in it <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
      </Link>
    </DetailSection>
  )
}
