"use client"

import { useCallback, useEffect, useState } from "react"
import { getErrorMessage } from "@/lib/errors"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { ArrowLeft, Loader2, UserPlus, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PageHeader } from "@/components/page-header"
import { MetaBillingHoldBanner } from "@/components/meta-billing-hold-banner"
import { StatStrip } from "@/components/stat-strip"
import { describeEnrollmentMix } from "@/lib/metric-reads"
import { useDripEnrollments } from "@/hooks/use-queries"
import { useActiveNumber } from "@/hooks/use-active-number"
import { EmptyState } from "@/components/empty-state"
import { DataTable, type Column } from "@/components/data-table"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { toast } from "react-hot-toast"
import {
  getDrip,
  listDripEnrollments,
  cancelDripEnrollment,
  type DripEnrollment,
  type DripEnrollmentStatus,
  type DripExitReason,
  type DripSequence,
} from "@/services/api"
import { EnrollDialog } from "../../enroll-dialog"

const PAGE_SIZE = 20

type StatusTab = "all" | DripEnrollmentStatus
const TILE_STATUSES: DripEnrollmentStatus[] = ["active", "completed", "cancelled", "stopped"]

function EnrollmentStatusBadge({ status }: { status: DripEnrollmentStatus }) {
  switch (status) {
    case "active":
      return (
        <Badge className="bg-info-soft text-info hover:bg-info-soft">
          Active
        </Badge>
      )
    case "completed":
      return (
        <Badge className="bg-success-soft text-success hover:bg-success-soft">
          Completed
        </Badge>
      )
    case "cancelled":
      return <Badge variant="secondary">Cancelled</Badge>
    case "stopped":
      return (
        <Badge className="bg-destructive-soft text-destructive hover:bg-destructive-soft">
          Stopped
        </Badge>
      )
    default:
      return <Badge variant="outline">{status}</Badge>
  }
}

/**
 * Why an enrollment ended, in the customer's words. The first four are the
 * sequence doing its job — a contact who answered shouldn't keep receiving
 * follow-ups — and read as neutral or good; the rest are the sequence being cut
 * short by something else.
 */
const EXIT_REASON_LABELS: Record<DripExitReason, string> = {
  replied: "They replied",
  button_clicked: "They tapped a button",
  tag_added: "A label was added",
  tag_removed: "A label was removed",
  opted_out: "They opted out",
  contact_deleted: "Contact deleted",
  unreachable: "Not reachable on WhatsApp",
  sequence_inactive: "Sequence turned off",
  send_failed: "A message failed",
}

const EXIT_REASON_TONE: Partial<Record<DripExitReason, string>> = {
  replied: "text-success",
  button_clicked: "text-success",
  opted_out: "text-destructive",
  send_failed: "text-destructive",
  unreachable: "text-destructive",
}

function relativeTime(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now()
  const abs = Math.abs(diff)
  const mins = Math.round(abs / 60000)
  const future = diff > 0
  const fmt = (n: number, unit: string) => `${future ? "in " : ""}${n} ${unit}${n === 1 ? "" : "s"}${future ? "" : " ago"}`
  if (mins < 60) return fmt(Math.max(mins, 1), "min")
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return fmt(hrs, "hour")
  return fmt(Math.round(hrs / 24), "day")
}

export default function DripEnrollmentsPage() {
  const params = useParams<{ dripId: string }>()
  const dripId = params.dripId
  const router = useRouter()

  // Until the number resolves, the enrollments query is disabled — not
  // loading — so `contextPending` holds the skeleton; otherwise the page read
  // "No enrollments yet" on every visit, and kept it when the lookup failed.
  const {
    active: context,
    error: contextError,
    pending: contextPending,
    retry: retryContext,
  } = useActiveNumber()
  const [drip, setDrip] = useState<DripSequence | null>(null)
  const [tiles, setTiles] = useState<Record<string, number>>({})
  const [statusTab, setStatusTab] = useState<StatusTab>("all")
  const [offset, setOffset] = useState(0)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [showEnroll, setShowEnroll] = useState(false)

  // The sequence itself only feeds the header and step count; a failure there
  // is a toast, the list below is unaffected.
  const accountId = context?.accountId
  useEffect(() => {
    if (!accountId || !dripId) return
    let cancelled = false
    getDrip(dripId, accountId)
      .then((res) => {
        if (!cancelled) setDrip(res)
      })
      .catch((err) => {
        if (!cancelled) toast.error(getErrorMessage(err) || "Failed to load sequence")
      })
    return () => {
      cancelled = true
    }
  }, [accountId, dripId])

  // Tile totals — one lightweight limit=1 query per status.
  const fetchTiles = useCallback(async () => {
    if (!context) return
    const entries = await Promise.all(
      TILE_STATUSES.map(async (status) => {
        try {
          const res = await listDripEnrollments(dripId, context.accountId, { status, limit: 1 })
          return [status, res.total ?? 0] as const
        } catch {
          // Left out, so the tile shows "-". It used to show 0, a count we
          // never got — "0 active" on a sequence that may be full of people.
          return null
        }
      })
    )
    setTiles(Object.fromEntries(entries.filter((e) => e !== null)))
  }, [context, dripId])

  const {
    data: enrollmentsPage,
    isLoading,
    error: enrollmentsError,
    refetch,
  } = useDripEnrollments(context?.accountId, dripId, {
    ...(statusTab === "all" ? {} : { status: statusTab }),
    limit: PAGE_SIZE,
    offset,
  })
  const enrollments: DripEnrollment[] = Array.isArray(enrollmentsPage?.items)
    ? enrollmentsPage.items
    : []
  const total = enrollmentsPage?.total ?? 0
  const loadError = enrollmentsError
    ? getErrorMessage(enrollmentsError, "Failed to load enrollments")
    : null

  const fetchEnrollments = useCallback(() => {
    refetch()
  }, [refetch])

  useEffect(() => {
    fetchTiles()
  }, [fetchTiles])

  const handleCancel = async (enrollment: DripEnrollment) => {
    if (!context) return
    setCancellingId(enrollment.id)
    try {
      await cancelDripEnrollment(dripId, enrollment.id, context.accountId)
      toast.success("Enrollment cancelled")
      fetchEnrollments()
      fetchTiles()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to cancel")
    } finally {
      setCancellingId(null)
    }
  }

  const stepCount = drip?.steps?.length ?? 0

  // Only with all four counts in hand: one missing count read as 0 turns
  // into a confident sentence ("all still mid-sequence") that isn't true.
  const enrollmentRead = TILE_STATUSES.every((s) => typeof tiles[s] === "number")
    ? describeEnrollmentMix({
        active: tiles.active,
        completed: tiles.completed,
        cancelled: tiles.cancelled,
        stopped: tiles.stopped,
      })
    : null

  const columns: Column<DripEnrollment>[] = [
    {
      key: "contact",
      header: "Contact",
      card: "title",
      className: "whitespace-nowrap",
      cell: (e) =>
        e.conversationId ? (
          <Link href={`/dashboard/chat/${e.conversationId}`} className="hover:underline">
            +{e.waId}
          </Link>
        ) : (
          <>+{e.waId}</>
        ),
    },
    {
      key: "status",
      header: "Status",
      card: "meta",
      cell: (e) => <EnrollmentStatusBadge status={e.status} />,
    },
    {
      key: "progress",
      header: "Progress",
      cardLabel: "Progress",
      className: "whitespace-nowrap text-sm",
      cell: (e) =>
        `Step ${Math.min(e.currentStepIndex + 1, stepCount || e.currentStepIndex + 1)}${
          stepCount ? ` of ${stepCount}` : ""
        }`,
    },
    {
      key: "next",
      header: "Next send",
      cardLabel: "Next send",
      className: "whitespace-nowrap text-sm text-muted-foreground hide-on-sm",
      cell: (e) =>
        e.status === "active" && e.nextStepAt ? (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="cursor-help">{relativeTime(e.nextStepAt)}</span>
              </TooltipTrigger>
              <TooltipContent>{new Date(e.nextStepAt).toLocaleString()}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : (
          "-"
        ),
    },
    {
      key: "sent",
      header: "Sent",
      cardLabel: "Sent",
      className: "text-sm hide-on-md",
      cell: (e) => e.sentCount,
    },
    {
      key: "exit",
      header: "Why it ended",
      cardLabel: "Ended because",
      className: "text-sm hide-on-md",
      // "Stopped" alone conflates the sequence working (they replied) with it
      // failing (they opted out). The reason is the only thing that separates
      // them, so it gets its own column rather than a tooltip.
      cell: (e) =>
        e.exitReason ? (
          <span className={EXIT_REASON_TONE[e.exitReason] ?? "text-muted-foreground"}>
            {EXIT_REASON_LABELS[e.exitReason] ?? e.exitReason}
          </span>
        ) : (
          <span className="text-muted-foreground">-</span>
        ),
    },
    {
      key: "issue",
      header: "Issue",
      cardLabel: "Issue",
      className: "max-w-64 hide-on-lg",
      cell: (e) => (
        <SendFailureCell
          error={e.lastError}
          errorCode={e.lastErrorCode}
          errorCategory={e.lastErrorCategory}
          // Still active: a held or retrying step, not a final failure.
          muted={e.status === "active"}
          wabaId={drip?.wabaId}
        />
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      card: "actions",
      cell: (e) =>
        e.status === "active" ? (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                title="Cancel enrollment"
                disabled={cancellingId === e.id}
                className="text-destructive hover:text-destructive"
              >
                {cancellingId === e.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" />
                )}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Cancel this enrollment?</AlertDialogTitle>
                <AlertDialogDescription>
                  +{e.waId} stops receiving the remaining steps. Already-sent messages are unaffected.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep active</AlertDialogCancel>
                <AlertDialogAction onClick={() => handleCancel(e)}>Cancel enrollment</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : (
          <span className="text-muted-foreground text-sm">-</span>
        ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Button variant="ghost" size="sm" onClick={() => router.push("/dashboard/drips")}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to sequences
        </Button>
        <PageHeader
          title={`Enrollments${drip ? `: ${drip.name}` : ""}`}
          actions={
            <Button onClick={() => setShowEnroll(true)} disabled={!context}>
              <UserPlus className="mr-2 h-4 w-4" /> Enroll contacts
            </Button>
          }
        />
      </div>

      {/* Steps aren't going out: say why, or the "active" count reads as fine. */}
      {drip?.isActive && drip.heldReason === "meta_payment" && (
        <MetaBillingHoldBanner
          subject="drip"
          accountId={context?.accountId}
          wabaId={drip.wabaId}
          phoneNumberId={drip.phoneNumberId}
        />
      )}

      <StatStrip
        stats={TILE_STATUSES.map((status) => ({
          label: status.charAt(0).toUpperCase() + status.slice(1),
          value: tiles[status] ?? "-",
        }))}
      />

      {/* "Stopped" is the tile that gets misread — it looks like breakage and is
          an exit condition doing its job. Renders nothing until enough
          enrolments have ended to describe. */}
      {enrollmentRead && <p className="text-sm text-muted-foreground">{enrollmentRead}</p>}

      <Card>
        <CardHeader>
          <CardTitle>Enrolled contacts</CardTitle>
          <CardDescription>
            Each contact moves through the steps on their own schedule. Only opted-in contacts receive
            messages; a contact who opts out is stopped automatically.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Tabs
            value={statusTab}
            onValueChange={(v) => {
              setStatusTab(v as StatusTab)
              setOffset(0)
            }}
          >
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="active">Active</TabsTrigger>
              <TabsTrigger value="completed">Completed</TabsTrigger>
              <TabsTrigger value="cancelled">Cancelled</TabsTrigger>
              <TabsTrigger value="stopped">Stopped</TabsTrigger>
            </TabsList>
          </Tabs>

          <DataTable
            columns={columns}
            rows={enrollments}
            getRowKey={(e) => e.id}
            isLoading={isLoading || contextPending}
            skeletonRows={6}
            error={
              !context && contextError ? (
                <EmptyState
                  plain
                  icon={UserPlus}
                  title="Couldn't load your WhatsApp number"
                  description="Everyone enrolled keeps moving through their steps on schedule. This is a problem reading your number."
                  action={
                    <Button variant="outline" onClick={() => void retryContext()}>
                      Try again
                    </Button>
                  }
                />
              ) : loadError ? (
                <EmptyState
                  plain
                  icon={UserPlus}
                  title="Couldn't load the enrolments"
                  description={`${loadError}. Everyone enrolled keeps moving through their steps on schedule, this is a problem reading the list.`}
                  action={
                    <Button variant="outline" onClick={fetchEnrollments}>
                      Try again
                    </Button>
                  }
                />
              ) : undefined
            }
            // Paged and filtered server-side: sorting here would only
            // reorder the current page.
            disableSorting
            pagination={{
              offset,
              pageSize: PAGE_SIZE,
              total,
              onOffsetChange: setOffset,
              noun: "enrollment",
            }}
            empty={
              <EmptyState
                icon={UserPlus}
                title={statusTab !== "all" ? "No enrollments in this status" : "No enrollments yet"}
                description="Enroll contacts to start moving them through this sequence."
                action={
                  <Button onClick={() => setShowEnroll(true)} disabled={!context}>
                    <UserPlus className="mr-2 h-4 w-4" /> Enroll contacts
                  </Button>
                }
              />
            }
          />

        </CardContent>
      </Card>

      {context && (
        <EnrollDialog
          open={showEnroll}
          onOpenChange={setShowEnroll}
          dripId={dripId}
          accountId={context.accountId}
          steps={drip?.steps ?? []}
          onEnrolled={() => {
            fetchEnrollments()
            fetchTiles()
          }}
        />
      )}
    </div>
  )
}
