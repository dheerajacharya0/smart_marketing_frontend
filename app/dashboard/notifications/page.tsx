"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { getErrorMessage } from "@/lib/errors"
import Link from "next/link"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Bell, CheckCircle, AlertTriangle, ShieldAlert, Loader2 } from "lucide-react"
import { acknowledgeAlert, type QualityAlert } from "@/services/api"
import { useAccountId } from "@/hooks/use-account-id"
import { useAlerts, queryKeys } from "@/hooks/use-queries"
import { messagingTierLabel } from "@/components/quality-badge"
import { Explain } from "@/components/explain"
import { DetailSection } from "@/components/detail-pane"
import { LoadFailed } from "@/components/load-failed"
import { SettingsPage } from "@/components/settings/settings-page"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/components/empty-state"
import { Skeleton } from "@/components/ui/skeleton"

// Plain-language meaning of a Meta quality rating, so a non-technical user knows
// what to actually do when their number's health changes.
function ratingMeaning(rating: string): { label: string; advice: string } {
  switch ((rating || "").toUpperCase()) {
    case "GREEN":
      return { label: "Healthy", advice: "Good to send, no action needed." }
    case "YELLOW":
      return { label: "At risk", advice: "Reduce marketing volume this week and watch replies." }
    case "RED":
      return { label: "Flagged", advice: "Pause marketing. Send only service replies until it recovers." }
    case "FLAGGED":
      return { label: "Flagged by Meta", advice: "Stop marketing sends, sending more risks a block." }
    default:
      return { label: rating || "Updated", advice: "Quality rating changed." }
  }
}

function severityOf(rating: string): "error" | "warning" | "success" | "info" {
  switch ((rating || "").toUpperCase()) {
    case "RED":
    case "FLAGGED":
      return "error"
    case "YELLOW":
      return "warning"
    case "GREEN":
      return "success"
    default:
      return "info"
  }
}

function alertIcon(rating: string) {
  switch (severityOf(rating)) {
    case "success":
      return <CheckCircle className="h-5 w-5 text-success" />
    case "error":
      return <ShieldAlert className="h-5 w-5 text-destructive" />
    case "warning":
      return <AlertTriangle className="h-5 w-5 text-warning" />
    default:
      return <Bell className="h-5 w-5 text-info" />
  }
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ""
  const diff = Date.now() - then
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return "Just now"
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? "" : "s"} ago`
  const days = Math.floor(hrs / 24)
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`
  return new Date(iso).toLocaleDateString()
}

export default function NotificationsPage() {
  // Shared, cached account lookup — see hooks/use-account-id. Resolving it here
  // by hand meant a transient failure rendered "No account connected" for an
  // account that exists.
  const { accountId, resolved } = useAccountId()
  // Shared cache with the sidebar badge, so marking one read decrements the
  // count in the same paint.
  const { data, isLoading: isLoadingAlerts, isError, refetch } = useAlerts(accountId)
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState("all")
  const [busyId, setBusyId] = useState<string | null>(null)
  const [markingAll, setMarkingAll] = useState(false)

  const alerts: QualityAlert[] = Array.isArray(data) ? data : []
  const isLoading = !resolved || (Boolean(accountId) && isLoadingAlerts)

  // Write the acked rows straight into the cache instead of refetching: the ack
  // response is authoritative and the list is small.
  const markRead = (ids: Set<string>) =>
    queryClient.setQueryData<QualityAlert[]>(queryKeys.alerts(accountId ?? ""), (prev) =>
      (prev ?? []).map((a) => (ids.has(a.id) ? { ...a, acknowledged: true } : a))
    )

  const ack = async (id: string) => {
    if (!accountId) return
    setBusyId(id)
    try {
      await acknowledgeAlert(id, accountId)
      markRead(new Set([id]))
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to mark as read")
    } finally {
      setBusyId(null)
    }
  }

  const ackAll = async () => {
    if (!accountId) return
    const unread = alerts.filter((a) => !a.acknowledged)
    setMarkingAll(true)
    const results = await Promise.allSettled(unread.map((a) => acknowledgeAlert(a.id, accountId)))
    setMarkingAll(false)
    // The ones that did go through are read, even when another failed.
    markRead(new Set(unread.filter((_, i) => results[i].status === "fulfilled").map((a) => a.id)))
    const failed = results.find((r) => r.status === "rejected")
    if (failed) toast.error(getErrorMessage(failed.reason) || "Failed to mark all as read")
    else toast.success("All marked as read")
  }

  const unreadCount = alerts.filter((a) => !a.acknowledged).length
  const filtered = alerts.filter((a) => {
    if (activeTab === "unread") return !a.acknowledged
    if (activeTab === "critical") return severityOf(a.newRating) === "error"
    return true
  })

  const criticalCount = alerts.filter((a) => severityOf(a.newRating) === "error").length

  return (
    <SettingsPage
      needsAccount
      title="Alerts"
      intro="Meta tells us when a number's health changes, and this is where it lands."
      actions={
        <Button variant="outline" className="h-11 sm:h-10" onClick={ackAll} disabled={unreadCount === 0 || markingAll}>
          Mark all as read
        </Button>
      }
    >
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-2">
        {/* Counts on the tabs: without them "Critical" is a tab you have to open
            to find out whether it was worth opening. */}
        <div className="bg-card px-4 py-3 sm:px-6">
          <div className="mx-auto max-w-3xl">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="all">All{alerts.length > 0 ? ` (${alerts.length})` : ""}</TabsTrigger>
              <TabsTrigger value="unread">Unread{unreadCount > 0 ? ` (${unreadCount})` : ""}</TabsTrigger>
              <TabsTrigger value="critical">Critical{criticalCount > 0 ? ` (${criticalCount})` : ""}</TabsTrigger>
            </TabsList>
          </div>
        </div>

        <TabsContent value={activeTab} className="mt-0 space-y-2">
          <DetailSection
            title="Number health alerts"
            description={
              <>
                Automatic alerts when a WhatsApp number&apos;s quality rating changes. Acting on these early keeps your
                number from being restricted by Meta.
              </>
            }
          >
            {isLoading ? (
              // Skeletons shaped like the rows they replace, so the card
              // doesn't resize when the alerts land.
              <div className="divide-y divide-border-subtle" role="status" aria-busy="true">
            <span className="sr-only">Loading alerts</span>
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex items-start gap-3 py-4">
                    <Skeleton className="h-5 w-5 shrink-0 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-56" />
                      <Skeleton className="h-3 w-full max-w-md" />
                    </div>
                  </div>
                ))}
              </div>
            ) : isError && !data ? (
              // Never "All clear": a flagged number reading as healthy is the one
              // wrong answer this page must not give.
              <LoadFailed message="Couldn't load your alerts, so we can't say whether there are any." onRetry={() => void refetch()} />
            ) : !accountId ? (
              <EmptyState
                plain
                icon={Bell}
                title="No account connected"
                description="Health alerts come from Meta about a specific number, so there's nothing to report until a WhatsApp account is linked."
                action={
                  <Button asChild>
                    <Link href="/dashboard/whatsapp">Connect WhatsApp</Link>
                  </Button>
                }
              />
            ) : filtered.length > 0 ? (
              <ul aria-label="Alerts" className="divide-y divide-border-subtle">
                {filtered.map((a) => {
                  const meaning = ratingMeaning(a.newRating)
                  return (
                    <li key={a.id} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
                      <div className="mt-0.5">{alertIcon(a.newRating)}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          {/*
                              The Explain trigger sits outside the truncating h3
                              (shrink-0 on the wrapper), or a long display number
                              would clip the `?` away exactly when it's needed.
                            */}
                          <div className="flex min-w-0 items-center">
                            <h3 className={cn("min-w-0 break-words", !a.acknowledged && "font-semibold")}>
                              Number quality: {meaning.label}
                              {a.displayPhoneNumber ? ` · ${a.displayPhoneNumber}` : ""}
                            </h3>
                            <span className="shrink-0">
                              <Explain term="quality-rating" />
                            </span>
                          </div>
                          <span className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs text-muted-foreground">
                            {relativeTime(a.createdAt)}
                            {!a.acknowledged && (
                              <span className="h-2.5 w-2.5 rounded-full bg-primary">
                                <span className="sr-only">Unread</span>
                              </span>
                            )}
                          </span>
                        </div>
                        <p className="text-sm text-muted-foreground mt-1">
                          {a.oldRating ? `Changed from ${a.oldRating} to ${a.newRating}. ` : `Now ${a.newRating}. `}
                          {meaning.advice}
                        </p>
                        {/*
                            Was ` (Messaging tier: TIER_1K.)` — Meta's raw enum,
                            meaningless to a shop owner. messagingTierLabel turns
                            it into the number that actually matters, and returns
                            null for tiers it doesn't know rather than leaking
                            the enum through.
                          */}
                        {messagingTierLabel(a.tier) && (
                          <p className="text-sm text-muted-foreground mt-1">
                            Daily limit: {messagingTierLabel(a.tier)}
                            <Explain term="messaging-tier" />
                          </p>
                        )}
                        {a.reason && (
                          <p className="mt-1 break-words text-xs text-muted-foreground">Reason: {a.reason}</p>
                        )}
                        {!a.acknowledged && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="-ml-2 mt-1 h-11 px-2 sm:h-8"
                            disabled={busyId === a.id}
                            onClick={() => ack(a.id)}
                          >
                            {busyId === a.id ? (
                              <Loader2 className="h-4 w-4 animate-spin mr-1" />
                            ) : null}
                            Mark as read
                          </Button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <EmptyState
                plain
                icon={CheckCircle}
                title="All clear"
                description={
                  activeTab === "unread"
                    ? "You've read every alert."
                    : activeTab === "critical"
                      ? "Nothing critical. A critical alert means Meta has flagged a number, and there is none."
                      : "No health alerts yet. Nothing here is good news. An empty list means Meta hasn't complained about any of your numbers."
                }
              />
            )}
          </DetailSection>

          <DetailSection>
            <p className="text-sm text-muted-foreground">
              These alerts are always on and can&apos;t be turned off. A number being restricted is
              not something to opt out of hearing about. Receiving them by email or push is still
              being built.
            </p>
          </DetailSection>
        </TabsContent>
      </Tabs>
    </SettingsPage>
  )
}
