"use client"

import { useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, Flag, Pencil, UserPlus, Users } from "lucide-react"

import { LoadFailed } from "@/components/load-failed"
import { MetaBillingHoldBanner } from "@/components/meta-billing-hold-banner"
import { PageHeader } from "@/components/page-header"
import { ThreadKnot } from "@/components/thread-list"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useActiveNumber } from "@/hooks/use-active-number"
import { queryKeys } from "@/hooks/use-queries"
import { formatDelay } from "@/lib/drip-utils"
import { getErrorMessage } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import { getDrip, listDripEnrollments, updateDrip, type DripEnrollmentStatus, type DripExitCondition } from "@/services/api"
import { EnrollDialog } from "../enroll-dialog"

const STATUSES: { status: DripEnrollmentStatus; label: string }[] = [
  { status: "active", label: "In it now" },
  { status: "completed", label: "Got every message" },
  { status: "stopped", label: "Stopped early" },
  { status: "cancelled", label: "Cancelled by you" },
]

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

/** One follow-up series: who starts it, what goes out when, and how people are doing. */
export default function DripPage() {
  const { dripId } = useParams<{ dripId: string }>()
  const { active, error: numberError, pending, retry } = useActiveNumber()
  const accountId = active?.accountId
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState(false)
  const [adding, setAdding] = useState(false)

  const drip = useQuery({
    queryKey: ["drip", accountId ?? "", dripId],
    queryFn: () => getDrip(dripId, accountId as string),
    enabled: Boolean(accountId),
  })
  const counts = useQuery({
    queryKey: ["drip-counts", accountId ?? "", dripId],
    queryFn: async () => {
      const totals = await Promise.all(
        STATUSES.map(({ status }) => listDripEnrollments(dripId, accountId as string, { status, limit: 1 })),
      )
      return Object.fromEntries(STATUSES.map(({ status }, i) => [status, totals[i].total ?? 0])) as Record<DripEnrollmentStatus, number>
    },
    enabled: Boolean(accountId),
  })

  const toggle = async (isActive: boolean) => {
    if (!accountId) return
    setSaving(true)
    try {
      await updateDrip(dripId, { accountId, isActive })
      await drip.refetch()
      void queryClient.invalidateQueries({ queryKey: queryKeys.drips(accountId) })
    } catch (err) {
      toastActionError(err, "Couldn't change this series")
    } finally {
      setSaving(false)
    }
  }

  const back = (
    <Button asChild variant="ghost" className="-ml-3 h-11">
      <Link href="/dashboard/drips">
        <ArrowLeft /> Back to follow-ups
      </Link>
    </Button>
  )

  if (!active && numberError) {
    return <LoadFailed className="py-16" message="Couldn't load your WhatsApp number." onRetry={() => void retry()} />
  }
  if (drip.isError && !drip.data) {
    return (
      <div className="space-y-4">
        {back}
        <LoadFailed
          className="py-16"
          message={`${getErrorMessage(drip.error, "Couldn't load this series")}. Anyone in it keeps getting their messages.`}
          onRetry={() => void drip.refetch()}
        />
      </div>
    )
  }
  if (!pending && !active) {
    return (
      <div className="space-y-4">
        {back}
        <p className="text-foreground-secondary">Connect a WhatsApp number first.</p>
      </div>
    )
  }
  if (!drip.data) {
    return (
      <div className="space-y-6" aria-busy aria-label="Loading">
        {back}
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    )
  }

  const d = drip.data
  const steps = d.steps ?? []
  const exits = d.exitConditions ?? []

  return (
    <div className="space-y-6">
      <div>
        {back}
        <PageHeader
          className="mb-0 mt-2"
          title={d.name}
          description={d.description || undefined}
          actions={
            <>
              <Button className="h-11 sm:h-10" onClick={() => setAdding(true)}>
                <UserPlus /> Add people
              </Button>
              <Button asChild variant="outline" className="h-11 sm:h-10">
                <Link href={`/dashboard/drips/${dripId}/edit`}>
                  <Pencil /> Edit
                </Link>
              </Button>
            </>
          }
        />
      </div>

      {d.isActive && d.heldReason === "meta_payment" && (
        <MetaBillingHoldBanner subject="drip" accountId={accountId} wabaId={d.wabaId} phoneNumberId={d.phoneNumberId} onResolved={() => void drip.refetch()} />
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>What goes out</CardTitle>
          </CardHeader>
          <CardContent>
            <ol>
              <ThreadKnot mark={<UserPlus aria-hidden className="h-4 w-4" />} tone="bg-muted text-foreground-secondary" last={false}>
                <p className="font-medium">
                  {d.triggerType === "tag" ? `Someone gets the label "${d.triggerTag}"` : "You add someone"}
                </p>
              </ThreadKnot>
              {steps.map((step, i) => (
                <ThreadKnot key={i} mark={i + 1} last={false}>
                  <p className="break-words font-medium">{step.templateName}</p>
                  <p className="text-sm text-foreground-secondary">
                    {step.delayHours <= 0 ? (i === 0 ? "Right away" : "Right after the one before") : `${formatDelay(step.delayHours)} later`}
                  </p>
                </ThreadKnot>
              ))}
              <ThreadKnot mark={<Flag aria-hidden className="h-4 w-4" />} tone="bg-success-soft text-success" last>
                <p className="font-medium">Done</p>
                <p className="text-sm text-foreground-secondary">
                  {exits.length > 0
                    ? `Stops sooner if ${exits.map(exitText).join(", or ")}.`
                    : "Everyone gets every message, even if they reply."}
                </p>
              </ThreadKnot>
            </ol>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardContent className="flex items-center justify-between gap-4 p-5 sm:p-6 sm:pt-6">
              <div>
                <p id="drip-on" className="font-medium">
                  {d.isActive ? "On" : "Off"}
                </p>
                <p className="text-sm text-foreground-secondary">
                  {d.isActive ? "New people can join and messages go out." : "Nothing is sent while this is off."}
                </p>
              </div>
              <Switch aria-labelledby="drip-on" checked={d.isActive} disabled={saving} onCheckedChange={(v) => void toggle(v)} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>People</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {counts.isError && !counts.data ? (
                <LoadFailed className="py-2" message="Couldn't count the people in this series." onRetry={() => void counts.refetch()} />
              ) : (
                <dl className="divide-y divide-border-subtle">
                  {STATUSES.map(({ status, label }) => (
                    <div key={status} className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-sm text-foreground-secondary">{label}</dt>
                      <dd className="font-mono font-semibold tabular-nums">
                        {counts.data ? counts.data[status].toLocaleString() : <Skeleton className="h-5 w-8" />}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              <Button asChild variant="outline" className="h-11 w-full">
                <Link href={`/dashboard/drips/${dripId}/enrollments`}>
                  <Users /> See everyone
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {accountId && (
        <EnrollDialog
          open={adding}
          onOpenChange={setAdding}
          dripId={dripId}
          accountId={accountId}
          steps={steps}
          onEnrolled={() => void counts.refetch()}
        />
      )}
    </div>
  )
}
