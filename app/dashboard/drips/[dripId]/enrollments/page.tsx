"use client"

import { useState } from "react"
import { useParams } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Loader2, UserPlus } from "lucide-react"
import { toast } from "react-hot-toast"
import { DetailHeader, DetailPane, DetailSection } from "@/components/detail-pane"
import { EmptyState } from "@/components/empty-state"
import { Chip, FilterChips, FilterGroup, MoreFilters, PickedChip } from "@/components/filter-chips"
import { ListSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { MetaBillingHoldBanner } from "@/components/meta-billing-hold-banner"
import { openGate } from "@/components/number-gates"
import { Pager } from "@/components/pager"
import { NumberRow } from "@/components/person-row"
import { SendFailureCell } from "@/components/send-failure-cell"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useDrip, useDripEnrollments, useDripPeople } from "@/hooks/use-queries"
import { useRealPage } from "@/hooks/use-real-page"
import { getErrorMessage } from "@/lib/errors"
import { describeEnrollmentMix } from "@/lib/metric-reads"
import { cn } from "@/lib/utils"
import { cancelDripEnrollment, type DripEnrollment, type DripEnrollmentStatus, type DripExitReason } from "@/services/api"
import { rereadDripPeople, useDripActions } from "../../use-drip-actions"

const PAGE_SIZE = 20

/** Shown as chips. The other two are under "More". */
const MAIN: { value?: DripEnrollmentStatus; label: string }[] = [
  { label: "All" },
  { value: "active", label: "In it now" },
  { value: "completed", label: "Finished" },
]
const REST: Partial<Record<DripEnrollmentStatus, string>> = { stopped: "Stopped early", cancelled: "Taken out by you" }

/**
 * Why it ended, in plain words. The first four are the series doing its job:
 * someone who answered shouldn't keep getting follow-ups. The rest are it being
 * cut short by something else.
 */
const EXIT_REASON: Record<DripExitReason, string> = {
  replied: "they replied",
  button_clicked: "they tapped a button",
  tag_added: "a label was added",
  tag_removed: "a label was removed",
  opted_out: "they opted out",
  contact_deleted: "the customer was deleted",
  unreachable: "not reachable on WhatsApp",
  sequence_inactive: "the series was turned off",
  send_failed: "a message failed",
}
const BAD_EXITS: readonly DripExitReason[] = ["opted_out", "send_failed", "unreachable"]

function fromNow(iso: string): string {
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000)
  // Due ones are picked up every so often, so a late one is normal.
  if (minutes <= 0) return "any moment"
  if (minutes < 60) return `in ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `in ${hours} ${hours === 1 ? "hour" : "hours"}`
  const days = Math.round(hours / 24)
  return `in ${days} ${days === 1 ? "day" : "days"}`
}

/** Everyone who joined a series, and how far they got. */
export default function DripPeoplePage() {
  const { dripId } = useParams<{ dripId: string }>()
  const queryClient = useQueryClient()
  const number = useActiveNumber()
  const accountId = number.active?.accountId
  const actions = useDripActions(accountId)
  const read = useDrip(accountId, dripId)
  const drip = read.data
  const counts = useDripPeople(accountId, dripId)
  const [status, setStatus] = useState<DripEnrollmentStatus>()
  const [offset, setOffset] = useState(0)
  const [leaving, setLeaving] = useState<DripEnrollment | null>(null)
  const people = useDripEnrollments(accountId, dripId, { status, limit: PAGE_SIZE, offset })
  const total = people.data?.total
  useRealPage({ offset, setOffset, pageSize: PAGE_SIZE, total }, ["drip-enrollments", accountId ?? "", dripId])

  const takeOut = useMutation({
    mutationFn: (e: DripEnrollment) => cancelDripEnrollment(dripId, e.id, accountId as string),
    onSuccess: () => {
      toast.success("Taken out of the series")
      rereadDripPeople(queryClient, accountId as string, dripId)
    },
    onError: (err) => toast.error(getErrorMessage(err) || "Couldn't take them out"),
  })

  const back = `/dashboard/drips/${dripId}`
  const gate = openGate({
    number,
    // Only its name and length come from there: the people are shown even when it can't be read.
    read: { data: drip ?? people.data, error: read.error, retry: read.refetch },
    thing: "series",
    meanwhile: "Everyone in it keeps getting their messages.",
    back,
    backLabel: "Back to the follow-up",
    title: "People",
    alone: true,
  })
  if (gate) return gate

  const filter = (next?: DripEnrollmentStatus) => {
    setStatus(next)
    setOffset(0)
  }
  const steps = drip?.steps?.length ?? 0
  const lineOf = (e: DripEnrollment) => {
    if (e.status === "completed") return "Got every message"
    const sent = `${e.sentCount} ${e.sentCount === 1 ? "message" : "messages"} sent`
    if (e.status === "active") {
      const step = Math.min(e.currentStepIndex + 1, steps || e.currentStepIndex + 1)
      return `Message ${step}${steps ? ` of ${steps}` : ""} goes ${e.nextStepAt ? fromNow(e.nextStepAt) : "next"}, ${sent}`
    }
    const why = e.exitReason ? (EXIT_REASON[e.exitReason] ?? e.exitReason) : null
    return (
      <>
        <span className={cn(e.exitReason && BAD_EXITS.includes(e.exitReason) && "text-destructive")}>
          {e.status === "cancelled" ? "Taken out by you" : why ? `Stopped, ${why}` : "Stopped early"}
        </span>
        , {sent}
      </>
    )
  }
  const mix = counts.data ? describeEnrollmentMix(counts.data) : null
  const rows = people.data?.items ?? []

  return (
    <DetailPane
      header={
        <DetailHeader
          alone
          back={back}
          backLabel="Back to the follow-up"
          title={drip ? `People in ${drip.name}` : "People"}
          line="Everyone on their own clock"
          actions={
            drip && (
              <Button className="h-11 shrink-0 px-3 sm:h-10 sm:px-4" onClick={() => actions.addPeople(drip)}>
                <UserPlus aria-hidden /> <span className="sr-only sm:not-sr-only">Add people</span>
              </Button>
            )
          }
        />
      }
    >
      {/* Messages aren't going out: say why, or "In it now" reads as fine. */}
      {drip?.isActive && drip.heldReason === "meta_payment" && (
        <DetailSection>
          <MetaBillingHoldBanner
            subject="drip"
            accountId={accountId}
            wabaId={drip.wabaId}
            phoneNumberId={drip.phoneNumberId}
            onResolved={() => void read.refetch()}
          />
        </DetailSection>
      )}

      <DetailSection>
        <FilterChips label="Which people">
          {MAIN.map((f) => (
            <Chip key={f.label} on={status === f.value} onClick={() => filter(f.value)}>
              {f.label}
            </Chip>
          ))}
          {status && REST[status] && <PickedChip onClear={() => filter()}>{REST[status]}</PickedChip>}
          <MoreFilters>
            <FilterGroup
              title="Didn't finish"
              value={status ?? ""}
              options={Object.entries(REST)}
              onChange={(v) => filter(v as DripEnrollmentStatus)}
            />
          </MoreFilters>
        </FilterChips>
        {/* "Stopped" looks like breakage and is mostly a reply doing its job.
            Says nothing until enough have ended to describe. */}
        {mix && !status && <p className="mt-3 text-sm text-foreground-secondary">{mix}</p>}
        <div className="mt-2">
          {!people.data ? (
            people.isError ? (
              <LoadFailed
                message="Couldn't load the people in this series. They keep getting their messages."
                onRetry={() => void people.refetch()}
              />
            ) : (
              <ListSkeleton label="Loading people" />
            )
          ) : rows.length === 0 ? (
            <EmptyState
              plain
              icon={UserPlus}
              title={status ? "Nobody here" : "Nobody yet"}
              description={status ? "Pick another filter to see the rest." : "Add people and each gets the first message on time."}
            />
          ) : (
            <ul aria-label="People in this series">
              {rows.map((e) => (
                <NumberRow
                  key={e.id}
                  waId={e.waId}
                  chatId={e.conversationId}
                  at={e.updatedAt}
                  line={lineOf(e)}
                  action={
                    e.status === "active" && (
                      <Button
                        variant="ghost"
                        className="h-11 px-2 text-foreground-secondary sm:h-9"
                        aria-label={`Take +${e.waId} out`}
                        disabled={takeOut.isPending && takeOut.variables.id === e.id}
                        onClick={() => setLeaving(e)}
                      >
                        {takeOut.isPending && takeOut.variables.id === e.id ? <Loader2 className="animate-spin" /> : "Take out"}
                      </Button>
                    )
                  }
                >
                  {e.lastError && (
                    <SendFailureCell
                      className="mt-1.5"
                      error={e.lastError}
                      errorCode={e.lastErrorCode}
                      errorCategory={e.lastErrorCategory}
                      // Still in it: held or tried again, not a final failure.
                      muted={e.status === "active"}
                      wabaId={drip?.wabaId}
                    />
                  )}
                </NumberRow>
              ))}
            </ul>
          )}
        </div>
        <Pager label="Pages of people" offset={offset} pageSize={PAGE_SIZE} total={total ?? 0} onChange={setOffset} />
      </DetailSection>

      <AlertDialog open={leaving !== null} onOpenChange={(open) => !open && setLeaving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Take +{leaving?.waId} out?</AlertDialogTitle>
            <AlertDialogDescription>They get no more messages from this series. What was already sent stays.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them in</AlertDialogCancel>
            <AlertDialogAction onClick={() => leaving && takeOut.mutate(leaving)}>Take out</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {actions.dialogs}
    </DetailPane>
  )
}
