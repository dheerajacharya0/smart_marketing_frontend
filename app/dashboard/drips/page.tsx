"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { getErrorMessage } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import { forActiveNumber } from "@/lib/active-number-scope"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Mails, Pencil, Plus, Trash2, UserPlus, Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { AutomationPickerNote } from "@/components/automation-picker-note"
import { InsightBanner } from "@/components/insight-banner"
import { useDrips, useEntitlementUsage } from "@/hooks/use-queries"
import { reportSilent } from "@/lib/observability"
import { useActiveNumber } from "@/hooks/use-active-number"
import { Explain } from "@/components/explain"
import { dripsInsight } from "@/lib/insights"
import { Switch } from "@/components/ui/switch"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { BandFigures, ConfirmDelete, OpenList, OpenListSkeleton, RowMenu } from "@/components/open-list"
import { EmptyState } from "@/components/empty-state"
import { toast } from "react-hot-toast"
import {
  getDrip,
  updateDrip,
  deleteDrip,
  type DripSequence,
} from "@/services/api"
import { DripLine } from "./drip-line"
import { EnrollDialog } from "./enroll-dialog"

export default function DripsPage() {
  const router = useRouter()
  // The drips query sits disabled (isLoading: false) until the number is
  // known, so `contextPending` stands in as the loading flag meanwhile. A
  // failed lookup is its own state, not "no number".
  const {
    active: context,
    error: contextError,
    pending: contextPending,
    retry: retryContext,
  } = useActiveNumber()
  const { data, isLoading, error, refetch } = useDrips(context?.accountId)
  // Memoised because it feeds a `useMemo` below: a fresh `[]` on every render
  // would recompute the insight every render.
  const drips: DripSequence[] = useMemo(
    () => forActiveNumber(Array.isArray(data) ? data : [], context?.phoneNumberId),
    [data, context?.phoneNumberId],
  )
  const loadError = error ? getErrorMessage(error, "Failed to load follow-ups") : null
  // The entitlement cap is account-wide, but the list above is filtered to
  // the selected number — without this, an account that splits active drips
  // across its numbers never sees the real total until a create is blocked.
  const { data: usage } = useEntitlementUsage(context?.accountId)
  const dripLimit = usage?.limits.activeDrips ?? null
  const dripsUsed = usage?.usage.activeDrips ?? null
  const [counts, setCounts] = useState<Record<string, { active: number; completed: number }>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<DripSequence | null>(null)
  const [enrollDripId, setEnrollDripId] = useState<string | null>(null)


  const fetchDrips = useCallback(() => {
    refetch()
  }, [refetch])

  // Enrollment counts are a second read per row — the list endpoint omits them.
  // Kept out of the query itself: one failed count must leave the other rows
  // and the list alone, which a single query result can't express.
  useEffect(() => {
    if (!context || drips.length === 0) return
    let cancelled = false
    drips.forEach(async (d) => {
      try {
        const detail = await getDrip(d.id, context.accountId)
        const enrollments = detail?.enrollments
        if (!cancelled && enrollments) {
          setCounts((prev) => ({ ...prev, [d.id]: enrollments }))
        }
      } catch (err) {
        // Leaves this row's count as "—". Breadcrumbed rather than silent, so a
        // detail endpoint failing for every row is discoverable.
        reportSilent(err, { source: "app/dashboard/drips/page.tsx", dripId: d.id })
      }
    })
    return () => {
      cancelled = true
    }
    // Keyed on the ids, not the array: a refetch returning the same sequences
    // must not re-fire a count request per row.
  }, [context, drips.map((d) => d.id).join(",")]) // eslint-disable-line react-hooks/exhaustive-deps

  // Enrollment counts arrive per row, after the list; folding them in here
  // means the banner appears once they land rather than not at all.
  const insight = useMemo(
    () =>
      dripsInsight({
        drips: drips.map((drip) => ({
          ...drip,
          ...(counts[drip.id] ? { enrollments: counts[drip.id] } : {}),
        })),
      }),
    [drips, counts],
  )

  const handleToggleActive = async (drip: DripSequence, next: boolean) => {
    if (!context) return
    setBusyId(drip.id)
    try {
      await updateDrip(drip.id, { accountId: context.accountId, isActive: next })
      refetch()
    } catch (err) {
      toastActionError(err, "Failed to update this follow-up")
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (drip: DripSequence) => {
    if (!context) return
    setBusyId(drip.id)
    try {
      await deleteDrip(drip.id, context.accountId)
      toast.success("Follow-up deleted")
      fetchDrips()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to delete this follow-up")
    } finally {
      setBusyId(null)
    }
  }

  const failed = (title: string, description: string, retry: () => void) => (
    <EmptyState
      plain
      icon={Mails}
      title={title}
      description={description}
      action={
        <Button variant="outline" onClick={retry}>
          Try again
        </Button>
      }
    />
  )
  const inside = Object.values(counts).reduce((n, c) => n + c.active, 0)
  const done = Object.values(counts).reduce((n, c) => n + c.completed, 0)
  const running = drips.filter((d) => d.isActive).length
  const counted = drips.length > 0 && drips.every((d) => counts[d.id])

  return (
    <div className="space-y-8">
      <PageHeader
        title="Drip follow-ups"
        description={
          <>
            A series of messages sent over days. Everyone moves along it on their own clock, from the moment they join.
            Only <Explain term="opt-in">opted-in</Explain> people get them.
          </>
        }
        actions={
          <Button className="h-11" onClick={() => router.push("/dashboard/drips/new")} disabled={!context}>
            <Plus /> New follow-up
          </Button>
        }
      >
        {counted && (
          <BandFigures
            figures={[
              { value: inside.toLocaleString(), label: inside === 1 ? "person on the way" : "people on the way" },
              { value: done.toLocaleString(), label: "went all the way" },
              {
                value: running,
                label:
                  dripLimit != null && dripsUsed != null
                    ? `running here, ${dripsUsed} of ${dripLimit} on your plan`
                    : "running",
              },
            ]}
          />
        )}
      </PageHeader>

      <InsightBanner insight={insight} />

      {isLoading || contextPending ? (
        <OpenListSkeleton className="h-20" />
      ) : loadError ? (
        failed(
          "Couldn't load your follow-ups",
          `${loadError}. Anyone already in one keeps getting their messages. This is a problem reading the list, not running it.`,
          () => void refetch(),
        )
      ) : !context && contextError ? (
        failed(
          "Couldn't load your WhatsApp number",
          "Your follow-ups are unaffected. Anyone in one keeps getting their messages. This is a problem reading your number.",
          () => void retryContext(),
        )
      ) : !context ? (
        <EmptyState
          plain
          icon={Mails}
          title="No registered WhatsApp number yet"
          description="Finish the WhatsApp setup before building a follow-up."
          action={
            <Button asChild>
              <Link href="/dashboard/whatsapp">Go to WhatsApp setup</Link>
            </Button>
          }
        />
      ) : drips.length === 0 ? (
        <EmptyState
          icon={Mails}
          title="No follow-ups yet"
          description="A welcome now, a tip after a day, an offer after a week. Write it once and everyone who joins gets it on time."
          action={
            <Button onClick={() => router.push("/dashboard/drips/new")}>
              <Plus /> New follow-up
            </Button>
          }
        />
      ) : (
        <OpenList label="Your follow-ups">
          {drips.map((drip) => (
            <li key={drip.id} className="relative space-y-5 py-7">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="break-words text-xl leading-snug">
                    <Link href={`/dashboard/drips/${drip.id}`} className="focus-ring rounded-sm underline-offset-4 hover:underline">
                      {drip.name}
                    </Link>
                  </h2>
                  {drip.isActive && drip.heldReason === "meta_payment" && (
                    <Badge className="mt-1 bg-destructive-soft text-destructive hover:bg-destructive-soft">Held: Meta billing</Badge>
                  )}
                  {drip.description && <p className="mt-0.5 text-sm text-foreground-secondary">{drip.description}</p>}
                </div>
                <label className="flex h-11 shrink-0 items-center gap-2.5 text-sm text-foreground-secondary">
                  <span className="max-sm:sr-only">{drip.isActive ? "Running" : "Off"}</span>
                  <Switch
                    checked={drip.isActive}
                    disabled={busyId === drip.id}
                    aria-label={`${drip.name} is running`}
                    onCheckedChange={(v) => handleToggleActive(drip, v)}
                  />
                </label>
                <RowMenu label={`Actions for ${drip.name}`} busy={busyId === drip.id}>
                  <DropdownMenuItem onSelect={() => setEnrollDripId(drip.id)}>
                    <UserPlus /> Add people
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href={`/dashboard/drips/${drip.id}/enrollments`}>
                      <Users /> See who is in it
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href={`/dashboard/drips/${drip.id}/edit`}>
                      <Pencil /> Edit
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(drip)}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </RowMenu>
              </div>
              <DripLine drip={drip} accountId={context.accountId} counts={counts[drip.id]} />
            </li>
          ))}
        </OpenList>
      )}

      <AutomationPickerNote current="drip" />

      <ConfirmDelete
        title={deleting && `Delete "${deleting.name}"?`}
        description="Everyone in it stops getting its messages right away. This can't be undone."
        onConfirm={() => deleting && handleDelete(deleting)}
        onClose={() => setDeleting(null)}
      />

      {context && enrollDripId && (
        <EnrollDialog
          open={!!enrollDripId}
          onOpenChange={(open) => !open && setEnrollDripId(null)}
          dripId={enrollDripId}
          accountId={context.accountId}
          steps={drips.find((d) => d.id === enrollDripId)?.steps ?? []}
          onEnrolled={fetchDrips}
        />
      )}
    </div>
  )
}
