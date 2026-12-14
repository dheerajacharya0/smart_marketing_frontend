"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { CheckCircle2, Copy, IndianRupee, Loader2, RefreshCw, X } from "lucide-react"
import { toast } from "react-hot-toast"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { getErrorMessage } from "@/lib/errors"
import { formatDateTime } from "@/lib/format-date"
import {
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_VARIANT,
  effectiveStatus,
  sortPaymentLinks,
} from "@/lib/payment-links"
import { queryKeys, useChatPaymentLinks } from "@/hooks/use-queries"
import { cancelPaymentLink, refreshPaymentLink, type PaymentLink } from "@/services/api"

/** How many links show before "Show all". Unpaid ones sort first. */
const COLLAPSED = 2

function LinkRow({
  link,
  accountId,
  onChanged,
}: {
  link: PaymentLink
  accountId: string
  onChanged: () => void
}) {
  const [busy, setBusy] = useState<"refresh" | "cancel" | null>(null)
  const status = effectiveStatus(link)

  const run = async (kind: "refresh" | "cancel") => {
    setBusy(kind)
    try {
      const next =
        kind === "refresh"
          ? await refreshPaymentLink(link.id, accountId)
          : await cancelPaymentLink(link.id, accountId)
      if (kind === "refresh") {
        const now = effectiveStatus(next)
        toast.success(now === "paid" ? "Paid!" : now === "created" ? "Not paid yet" : PAYMENT_STATUS_LABEL[now])
      } else {
        toast.success("Link cancelled. The buyer can no longer pay it.")
      }
      onChanged()
    } catch (err) {
      toast.error(getErrorMessage(err))
      onChanged()
    } finally {
      setBusy(null)
    }
  }

  const copy = async () => {
    if (!link.shortUrl) return
    try {
      await navigator.clipboard.writeText(link.shortUrl)
      toast.success("Link copied")
    } catch {
      toast.error("Couldn't copy the link")
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      {status === "paid" ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
      ) : (
        <IndianRupee className="h-4 w-4 shrink-0 text-muted-foreground" />
      )}
      <span className="font-medium">{link.amount}</span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground" title={link.description}>
        {link.description}
      </span>
      <Badge variant={PAYMENT_STATUS_VARIANT[status]} className="shrink-0">
        {PAYMENT_STATUS_LABEL[status]}
      </Badge>
      <span className="shrink-0 text-xs text-muted-foreground">
        {status === "paid" && link.paidAt ? formatDateTime(link.paidAt) : formatDateTime(link.createdAt)}
      </span>
      {link.status === "created" && (
        <span className="flex shrink-0 items-center">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title="Check with Razorpay now"
            aria-label="Check payment status"
            disabled={busy !== null}
            onClick={() => run("refresh")}
          >
            {busy === "refresh" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          </Button>
          {/* Past its expiry by the clock, only "check now" makes sense: the
              link no longer opens and Razorpay would refuse a cancel. */}
          {status === "created" && (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                title="Copy link"
                aria-label="Copy payment link"
                onClick={copy}
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                title="Cancel link"
                aria-label="Cancel payment link"
                disabled={busy !== null}
                onClick={() => run("cancel")}
              >
                {busy === "cancel" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
              </Button>
            </>
          )}
        </span>
      )}
    </div>
  )
}

/**
 * Payment links sent in this chat, above the composer. Renders nothing until
 * the chat has one. Polls while one is unpaid (see useChatPaymentLinks), so
 * "Paid" appears without a reload.
 */
export function PaymentLinksStrip({
  accountId,
  phoneNumberId,
  contactWaId,
}: {
  accountId: string
  phoneNumberId: string
  contactWaId: string
}) {
  const queryClient = useQueryClient()
  const { data } = useChatPaymentLinks(accountId, phoneNumberId, contactWaId)
  const [expanded, setExpanded] = useState(false)
  if (!data?.length) return null

  const links = sortPaymentLinks(data)
  const shown = expanded ? links : links.slice(0, COLLAPSED)
  const onChanged = () =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.chatPaymentLinks(accountId, phoneNumberId, contactWaId),
    })

  return (
    <div className="space-y-1.5 rounded-md border bg-muted/30 p-2">
      {shown.map((link) => (
        <LinkRow key={link.id} link={link} accountId={accountId} onChanged={onChanged} />
      ))}
      {links.length > COLLAPSED && (
        <button
          type="button"
          className="text-xs text-muted-foreground underline underline-offset-4"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Show fewer" : `Show all ${links.length} payment links`}
        </button>
      )}
    </div>
  )
}
