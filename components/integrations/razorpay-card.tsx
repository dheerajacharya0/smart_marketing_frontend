"use client"

import { useState } from "react"
import Link from "next/link"
import { useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, CheckCircle2, Copy, Eye, EyeOff, IndianRupee, Loader2, Unplug } from "lucide-react"
import { toast } from "react-hot-toast"
import { LinesSkeleton } from "@/components/ui/skeleton"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { LoadFailed } from "@/components/load-failed"
import { DetailSection } from "@/components/detail-pane"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import { getErrorMessage } from "@/lib/errors"
import { formatDateTime } from "@/lib/format-date"
import {
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_VARIANT,
  connectionWarning,
  effectiveStatus,
  refundLabel,
} from "@/lib/payment-links"
import { queryKeys, usePaymentLinks, useRazorpayConnection } from "@/hooks/use-queries"
import { connectRazorpay, disconnectRazorpay } from "@/services/api"

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} copied`)
  } catch {
    toast.error(`Couldn't copy the ${what.toLowerCase()}`)
  }
}

function ConnectForm({
  accountId,
  reconnect,
  onDone,
}: {
  accountId: string
  reconnect?: boolean
  onDone?: () => void
}) {
  const queryClient = useQueryClient()
  const [keyId, setKeyId] = useState("")
  const [keySecret, setKeySecret] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await connectRazorpay(accountId, keyId.trim(), keySecret.trim())
      toast.success(reconnect ? "Razorpay reconnected" : "Razorpay connected")
      setKeyId("")
      setKeySecret("")
      await queryClient.invalidateQueries({ queryKey: queryKeys.razorpay(accountId) })
      onDone?.()
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't connect Razorpay"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="razorpay-key-id">Key id</Label>
          <Input
            id="razorpay-key-id"
            value={keyId}
            onChange={(e) => setKeyId(e.target.value)}
            placeholder="rzp_live_…"
            autoComplete="off"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="razorpay-key-secret">Key secret</Label>
          <Input
            id="razorpay-key-secret"
            type="password"
            value={keySecret}
            onChange={(e) => setKeySecret(e.target.value)}
            autoComplete="off"
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        In Razorpay: Account &amp; Settings → API Keys → Generate key. The secret is shown once there; we
        store it encrypted. Test keys (rzp_test_…) work too, without moving real money.
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !keyId.trim() || !keySecret.trim()}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {reconnect ? "Save new keys" : "Connect Razorpay"}
        </Button>
        {reconnect && onDone && (
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  )
}

function WebhookSetup({
  url,
  secret,
  events,
  seenAt,
}: {
  url: string | null | undefined
  secret: string | undefined
  events: string[] | undefined
  seenAt: string | null
}) {
  const [showSecret, setShowSecret] = useState(false)
  if (!url || !secret) {
    return (
      <p className="text-xs text-muted-foreground">
        Links settle by checking Razorpay every minute or so. (Instant webhook updates aren&apos;t set up on
        this server.)
      </p>
    )
  }
  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">Webhook (recommended)</p>
        {seenAt ? (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <CheckCircle2 className="h-3.5 w-3.5 text-success" /> Last received {formatDateTime(seenAt)}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">Not received yet</span>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Marks links paid the moment the buyer pays. In Razorpay: Account &amp; Settings → Webhooks → Add new
        webhook, then paste these and tick the events below.
      </p>
      <div className="grid gap-1.5">
        <Label className="text-xs">Webhook URL</Label>
        <div className="flex gap-2">
          <Input readOnly value={url} className="font-mono text-xs" />
          <Button type="button" variant="outline" size="icon" aria-label="Copy webhook URL" onClick={() => copy(url, "URL")}>
            <Copy className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label className="text-xs">Secret</Label>
        <div className="flex gap-2">
          <Input
            readOnly
            type={showSecret ? "text" : "password"}
            value={secret}
            className="font-mono text-xs"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={showSecret ? "Hide secret" : "Show secret"}
            onClick={() => setShowSecret((v) => !v)}
          >
            {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </Button>
          <Button type="button" variant="outline" size="icon" aria-label="Copy secret" onClick={() => copy(secret, "Secret")}>
            <Copy className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {events && events.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Events: {events.map((e) => <code key={e} className="mr-1.5 text-foreground">{e}</code>)}
        </p>
      )}
      {events?.includes("refund.processed") && (
        <p className="text-xs text-muted-foreground">
          <code className="text-foreground">refund.processed</code> keeps Revenue right when you refund a payment.
          Set the webhook up before? Edit it in Razorpay and tick this one too.
        </p>
      )}
    </div>
  )
}

function RecentLinks({ accountId }: { accountId: string }) {
  const { data, isLoading, isError, refetch } = usePaymentLinks(accountId)
  if (isLoading) return <Loader2 className="h-4 w-4 animate-spin text-primary" />
  if (isError && !data) return <LoadFailed message="Couldn't load your payment links." onRetry={() => void refetch()} />
  const links = (data ?? []).filter((l) => l.status !== "creating").slice(0, 10)
  if (links.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        No payment links yet. Send one from any chat with the ₹ button, or with the &quot;Send a payment link&quot;
        action in{" "}
        <Link href="/dashboard/automation" className="underline underline-offset-4">
          Automation
        </Link>
        .
      </p>
    )
  }
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">Recent payment links</p>
      <ul className="divide-y rounded-md border">
        {links.map((l) => {
          const status = effectiveStatus(l)
          const refund = refundLabel(l)
          return (
            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-2 text-sm">
              <span className="font-medium">{l.amount}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {l.description} · +{l.contactWaId}
              </span>
              <Badge variant={PAYMENT_STATUS_VARIANT[status]}>{PAYMENT_STATUS_LABEL[status]}</Badge>
              {refund && <Badge variant="outline">{refund}</Badge>}
              <span className="text-xs text-muted-foreground">
                {formatDateTime(l.paidAt ?? l.createdAt)}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * Payment links: the business connects its OWN Razorpay account, so buyers pay
 * the business directly; we never hold the money.
 */
export function RazorpayCard({ accountId }: { accountId: string | null }) {
  const queryClient = useQueryClient()
  const { data, isLoading, isError, refetch } = useRazorpayConnection(accountId)
  const [reconnecting, setReconnecting] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)

  const disconnect = async () => {
    if (!accountId) return
    setDisconnecting(true)
    try {
      await disconnectRazorpay(accountId)
      toast.success("Razorpay disconnected. Past payments stay in Revenue.")
      await queryClient.invalidateQueries({ queryKey: queryKeys.razorpay(accountId) })
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setDisconnecting(false)
    }
  }

  const warning = connectionWarning(data)

  return (
    <DetailSection
      title={
        <span className="flex flex-wrap items-center gap-2">
          <IndianRupee className="h-5 w-5" /> Razorpay payment links
          {data?.connected && (
            <Badge variant={data.status === "error" ? "destructive" : "default"}>
              {data.status === "error" ? "Needs reconnecting" : "Connected"}
            </Badge>
          )}
          {data?.connected && data.mode === "test" && <Badge variant="outline">Test mode</Badge>}
        </span>
      }
      description={
        <>
          Ask for payment inside a chat: the buyer gets a &quot;Pay now&quot; button and pays by UPI, card or
          netbanking on your own Razorpay account. Paid links show up in{" "}
          <Link href="/dashboard/revenue" className="underline underline-offset-4">
            Revenue
          </Link>{" "}
          and can trigger an automation.
        </>
      }
    >
      <div className="space-y-4">
        {isLoading || !accountId ? (
          <LinesSkeleton label="Loading Razorpay" />
        ) : isError && !data ? (
          <LoadFailed message="Couldn't check your Razorpay connection. If it is connected, it keeps working." onRetry={() => void refetch()} />
        ) : !data?.connected ? (
          <ConnectForm accountId={accountId} />
        ) : (
          <>
            {warning && (
              <p className="flex items-start gap-2 rounded-md bg-warning-soft p-2 text-sm text-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                {warning}
              </p>
            )}
            {data.keyId && (
              <p className="text-sm text-muted-foreground">
                Key <code className="text-foreground">{data.keyId}</code> · connected {formatDateTime(data.connectedAt)}
              </p>
            )}
            <WebhookSetup
              url={data.webhookUrl}
              secret={data.webhookSecret}
              events={data.webhookEvents}
              seenAt={data.webhookSeenAt}
            />
            {reconnecting ? (
              <ConnectForm accountId={accountId} reconnect onDone={() => setReconnecting(false)} />
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setReconnecting(true)}>
                  Change keys
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="sm" disabled={disconnecting}>
                      <Unplug className="mr-2 h-4 w-4" /> Disconnect
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Disconnect Razorpay?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Nobody can send new payment links until you connect again. Links already sent still
                        work at Razorpay: with the webhook set up, payments on them still show here and in
                        Revenue; without it they aren&apos;t tracked. Cancel unpaid links first if you
                        don&apos;t want them paid. Past payments stay in Revenue, and reconnecting keeps the
                        same webhook.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Keep connected</AlertDialogCancel>
                      <AlertDialogAction onClick={disconnect}>Disconnect</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            )}
            <RecentLinks accountId={accountId} />
          </>
        )}
      </div>
    </DetailSection>
  )
}
