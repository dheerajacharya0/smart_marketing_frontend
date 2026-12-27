"use client"

import { Suspense, useState, type ReactNode } from "react"
import Link from "next/link"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, CircleHelp, ExternalLink, Loader2, RefreshCw } from "lucide-react"
import { toast } from "react-hot-toast"

import { DisconnectNumberDialog } from "@/components/disconnect-number-dialog"
import { Explain } from "@/components/explain"
import { LoadFailed } from "@/components/load-failed"
import { PageHeader } from "@/components/page-header"
import { QualityBadge, messagingTierLabel, relativeTime } from "@/components/quality-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { queryKeys, useFacebookAccounts, useWabaHealth, useWhatsappPhoneNumbers } from "@/hooks/use-queries"
import { numberLabel, pickAccountNumbers } from "@/lib/account-numbers"
import { getErrorMessage } from "@/lib/errors"
import { formatDateTimeShort } from "@/lib/format-date"
import { getWabaHealth, type WabaHealth } from "@/services/api"

/**
 * One WhatsApp number: whether it can send, its limits, and its settings.
 * The address carries the account (the folder's older `wabaId` name aside);
 * `?number=` says which of its numbers.
 */
function NumberPageContent() {
  const { wabaId: accountId } = useParams<{ wabaId: string }>()
  const wanted = useSearchParams().get("number")
  const router = useRouter()
  const queryClient = useQueryClient()
  const numbers = useWhatsappPhoneNumbers(accountId)
  const accounts = useFacebookAccounts()
  const health = useWabaHealth(accountId)
  const [checking, setChecking] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)

  const account = accounts.data?.find((a) => a.id === accountId)
  const all = Array.isArray(numbers.data) ? numbers.data : []
  const { primary, others } = pickAccountNumbers(account?.whatsappBusinessDetails?.phoneNumberId, all)
  const number = (wanted ? all.find((n) => n.phoneNumberId === wanted) : null) ?? primary
  const siblings = [primary, ...others].filter((n) => n !== null && n !== number)

  const back = (
    <Button asChild variant="ghost" className="-ml-3 h-11">
      <Link href="/dashboard/whatsapp">
        <ArrowLeft /> Back to numbers
      </Link>
    </Button>
  )

  if (numbers.isError && !numbers.data) {
    return (
      <div className="space-y-4">
        {back}
        <LoadFailed
          className="py-16"
          message={`${getErrorMessage(numbers.error, "Couldn't load this number")}. It keeps working as before.`}
          onRetry={() => void numbers.refetch()}
        />
      </div>
    )
  }
  if (numbers.isLoading || accounts.isLoading) return <Loading back={back} />
  if (!number) {
    return (
      <div className="space-y-4">
        {back}
        <h1 className="text-2xl">No number here yet</h1>
        <p className="text-foreground-secondary">This account has no connected WhatsApp number.</p>
        <Button asChild className="h-11">
          <Link href="/dashboard/whatsapp">See your numbers</Link>
        </Button>
      </div>
    )
  }

  const connected = number.status === "registered"
  const canManage = account?.role !== "agent"
  const state = Array.isArray(health.data) ? health.data.find((h) => h.phoneNumberId === number.phoneNumberId) : undefined
  // Meta sends a number's own tier only with a quality update; until then the
  // account's limit stands in, and that one is stored for the main number.
  const limit = messagingTierLabel(number.messagingTier ?? (number === primary ? account?.messagingLimit : null))
  const setup = new URLSearchParams({ wabaId: number.wabaId, phoneNumberId: number.phoneNumberId })

  const check = async () => {
    setChecking(true)
    try {
      queryClient.setQueryData(queryKeys.wabaHealth(accountId), await getWabaHealth(accountId, true))
      toast.success("Checked with Meta")
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't check with Meta."))
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        {back}
        <PageHeader
          className="mb-0 mt-2"
          title={number.displayPhoneNumber || number.verifiedName || "WhatsApp number"}
          description={number.displayPhoneNumber ? number.verifiedName || undefined : undefined}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Can it send?</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {!connected ? (
              <Verdict tone="warning" title="Disconnected from this workspace">
                Its chats are kept. Reconnect it from your list of numbers.
              </Verdict>
            ) : account?.needsReauth ? (
              <Verdict tone="warning" title="Meta needs you to sign in again">
                Go to your list of numbers and press Reconnect.
              </Verdict>
            ) : health.isError && !health.data ? (
              <LoadFailed className="py-2" message="Couldn't read this number's health." onRetry={() => void health.refetch()} />
            ) : health.isLoading ? (
              <Skeleton className="h-12 w-full" />
            ) : (
              <HealthVerdict state={state} />
            )}
            {connected && canManage && (
              <Button variant="outline" className="h-11" onClick={() => void check()} disabled={checking}>
                {checking ? <Loader2 className="animate-spin" /> : <RefreshCw />} Check with Meta now
              </Button>
            )}

            <dl className="divide-y divide-border-subtle border-t border-border-subtle">
              <Row
                label={
                  <>
                    Quality <Explain term="quality-rating" />
                  </>
                }
              >
                <QualityBadge rating={number.qualityRating} updatedAt={number.qualityUpdatedAt} />
              </Row>
              <Row
                label={
                  <>
                    Daily limit <Explain term="messaging-tier" />
                  </>
                }
              >
                {limit ?? "Meta hasn't told us yet"}
              </Row>
              <Row label="Calls">
                {number.callingIneligibleReason
                  ? number.callingIneligibleReason
                  : number.callingEnabled
                    ? "On"
                    : "Not turned on yet"}
              </Row>
              <Row label="WhatsApp Business app">{number.coexistence ? "Also used on the app" : "Not used on the app"}</Row>
              <Row label="Added by">{number.addedBy ? number.addedBy.name || number.addedBy.email : "Not recorded"}</Row>
              {number.createdAt && <Row label="Added on">{formatDateTimeShort(number.createdAt)}</Row>}
            </dl>
          </CardContent>
        </Card>

        <div className="space-y-6">
          {connected && (
            <Card>
              <CardHeader>
                <CardTitle>Settings</CardTitle>
              </CardHeader>
              <CardContent className="pb-3">
                <ul className="divide-y divide-border-subtle">
                  <Door
                    href={`/dashboard/whatsapp/${accountId}/templates?${new URLSearchParams({ wabaId: number.wabaId })}`}
                    title="Templates"
                    hint="Messages Meta has approved"
                  />
                  {canManage && (
                    <Door
                      href={`/dashboard/whatsapp/${accountId}/step-4?${setup}`}
                      title="Welcome message and quick questions"
                      hint="What people see when they open a chat with you"
                    />
                  )}
                  {canManage && <Door href="/dashboard/ai" title="AI assistant" hint="Whether AI answers on this number" />}
                  {canManage && <Door href="/dashboard/settings/team" title="Team" hint="Who can use this number" />}
                </ul>
              </CardContent>
            </Card>
          )}

          {siblings.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Your other numbers</CardTitle>
              </CardHeader>
              <CardContent className="pb-3">
                <ul className="divide-y divide-border-subtle">
                  {siblings.map((n) => (
                    <Door
                      key={n!.id}
                      href={`/dashboard/whatsapp/${accountId}?number=${n!.phoneNumberId}`}
                      title={numberLabel(n!)}
                      hint={n!.verifiedName ?? ""}
                    />
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {connected && canManage && (
            <div>
              <Button
                variant="ghost"
                className="h-11 text-destructive hover:text-destructive"
                onClick={() => setDisconnecting(true)}
              >
                Disconnect this number
              </Button>
              <p className="px-4 text-sm text-foreground-secondary">You type the number to confirm. Your chats are kept.</p>
            </div>
          )}
        </div>
      </div>

      {disconnecting && (
        <DisconnectNumberDialog
          open
          onOpenChange={setDisconnecting}
          accountId={accountId}
          phoneNumberId={number.phoneNumberId}
          label={numberLabel(number)}
          phoneNumber={number.displayPhoneNumber ?? null}
          wabaId={number.wabaId}
          onDisconnected={() => {
            toast.success("Number disconnected")
            void queryClient.invalidateQueries({ queryKey: ["whatsapp-accounts"] })
            void queryClient.invalidateQueries({ queryKey: queryKeys.phoneNumbers(accountId) })
            router.push("/dashboard/whatsapp")
          }}
        />
      )}
    </div>
  )
}

function HealthVerdict({ state }: { state: WabaHealth | undefined }) {
  const checked = relativeTime(state?.checkedAt)
  if (!state?.status) {
    return (
      <Verdict tone="unknown" title="Not checked yet">
        Meta hasn&apos;t told us about this number. That doesn&apos;t mean anything is wrong.
      </Verdict>
    )
  }
  const good = state.status === "AVAILABLE"
  return (
    <div className="space-y-3">
      <Verdict
        tone={good ? "good" : "warning"}
        title={good ? "Yes, Meta lets this number send" : state.status === "BLOCKED" ? "No, Meta has blocked sending" : "Yes, but Meta is limiting it"}
      >
        {checked ? `Checked ${checked}.` : null}
      </Verdict>
      {(state.problems ?? []).map((p, i) => (
        <div key={i} className="ml-9">
          <p className="text-sm font-medium">{p.label}</p>
          <p className="text-sm text-foreground-secondary">{p.hint}</p>
          {p.fixUrl && (
            <Button asChild variant="link" className="h-11 px-0">
              <a href={p.fixUrl} target="_blank" rel="noopener noreferrer">
                Fix it at Meta <ExternalLink />
              </a>
            </Button>
          )}
        </div>
      ))}
    </div>
  )
}

const VERDICT = {
  good: { icon: CheckCircle2, className: "text-success" },
  warning: { icon: CircleAlert, className: "text-warning" },
  unknown: { icon: CircleHelp, className: "text-foreground-secondary" },
}

function Verdict({ tone, title, children }: { tone: keyof typeof VERDICT; title: string; children?: ReactNode }) {
  const { icon: Icon, className } = VERDICT[tone]
  return (
    <div className="flex items-start gap-3">
      <Icon aria-hidden className={`mt-0.5 h-6 w-6 shrink-0 ${className}`} />
      <div>
        <p className="font-medium">{title}</p>
        {children && <p className="text-sm text-foreground-secondary">{children}</p>}
      </div>
    </div>
  )
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt className="shrink-0 text-sm text-foreground-secondary">{label}</dt>
      <dd className="min-w-0 break-words text-right text-sm">{children}</dd>
    </div>
  )
}

function Door({ href, title, hint }: { href: string; title: string; hint: string }) {
  return (
    <li>
      <Link href={href} className="focus-ring group flex min-h-14 items-center gap-3 rounded-sm py-2">
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium group-hover:underline group-hover:underline-offset-4">{title}</span>
          <span className="block text-sm text-foreground-secondary">{hint}</span>
        </span>
        <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-foreground-secondary" />
      </Link>
    </li>
  )
}

function Loading({ back }: { back?: ReactNode }) {
  return (
    <div className="space-y-6" aria-busy aria-label="Loading">
      {back}
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-64 w-full rounded-lg" />
    </div>
  )
}

export default function NumberPage() {
  // useSearchParams needs a Suspense boundary or the production build fails.
  return (
    <Suspense fallback={<Loading />}>
      <NumberPageContent />
    </Suspense>
  )
}
