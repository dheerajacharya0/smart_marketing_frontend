"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { getErrorMessage } from "@/lib/errors"
import { formatPaise } from "@/lib/payment-links"
import {
  PAYMENT_DESCRIPTION_MAX,
  PAYMENT_MESSAGE_MAX,
  parseRupeesToPaise,
} from "@/lib/automation-rules"

/** Expiry choices, in hours. "never" leaves the link open until paid or cancelled. */
const EXPIRY_CHOICES: { value: string; label: string }[] = [
  { value: "never", label: "Never" },
  { value: "24", label: "After 1 day" },
  { value: "72", label: "After 3 days" },
  { value: "168", label: "After 7 days" },
]

export interface PaymentRequestInput {
  amount: string
  description: string
  message?: string
  expiresInHours?: number
}

/**
 * "Request payment" from the chat: a Razorpay link on the business's own
 * account, sent as a "Pay now" button. Free-form, so only inside the 24-hour
 * window; the composer disables the button outside it.
 */
export function PaymentRequestDialog({
  open,
  onOpenChange,
  testMode,
  onSend,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Razorpay test keys: the link works, but no real money moves. */
  testMode?: boolean
  /** Resolves on success; rejects with an Error whose message is shown inline. */
  onSend: (input: PaymentRequestInput) => Promise<void>
}) {
  const [amount, setAmount] = useState("")
  const [description, setDescription] = useState("")
  const [message, setMessage] = useState("")
  const [expiry, setExpiry] = useState("never")
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setAmount("")
    setDescription("")
    setMessage("")
    setExpiry("never")
    setError(null)
  }, [open])

  const paise = parseRupeesToPaise(amount)
  const amountProblem =
    amount.trim() && paise == null ? "Enter an amount from ₹1 to ₹1,00,00,000, with at most two decimals" : null
  const canSend = paise != null && description.trim().length > 0 && !isSending

  const send = async () => {
    if (!canSend) return
    setIsSending(true)
    setError(null)
    try {
      await onSend({
        amount: amount.trim(),
        description: description.trim(),
        message: message.trim() || undefined,
        expiresInHours: expiry === "never" ? undefined : Number(expiry),
      })
      onOpenChange(false)
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't send the payment link"))
    } finally {
      setIsSending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(now) => !isSending && onOpenChange(now)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Request payment</DialogTitle>
          <DialogDescription>
            Sends a Razorpay payment link from your own Razorpay account as a &quot;Pay now&quot; button. When
            it&apos;s paid, you&apos;ll see it here and in Revenue.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-1.5">
            <Label htmlFor="payment-amount">Amount (₹)</Label>
            <Input
              id="payment-amount"
              inputMode="decimal"
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="499"
            />
            {amountProblem ? (
              <p className="text-xs text-destructive">{amountProblem}</p>
            ) : paise != null ? (
              <p className="text-xs text-muted-foreground">{formatPaise(paise)}</p>
            ) : null}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="payment-description">What it&apos;s for</Label>
            <Input
              id="payment-description"
              value={description}
              maxLength={PAYMENT_DESCRIPTION_MAX}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Order #1077"
            />
            <p className="text-xs text-muted-foreground">Shown in the message and on the Razorpay page.</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="payment-message">Message (optional)</Label>
            <Textarea
              id="payment-message"
              value={message}
              maxLength={PAYMENT_MESSAGE_MAX}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                paise != null && description.trim()
                  ? `Payment request: ${formatPaise(paise)}\n${description.trim()}`
                  : "Default: the amount and what it's for"
              }
              rows={3}
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Link expires</Label>
            <Select value={expiry} onValueChange={setExpiry}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EXPIRY_CHOICES.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {testMode && (
            <p className="rounded-md bg-warning-soft p-2 text-xs text-warning">
              Razorpay is connected with test keys: the link opens Razorpay&apos;s test checkout and no real
              money moves.
            </p>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSending}>
            Cancel
          </Button>
          <Button onClick={send} disabled={!canSend}>
            {isSending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Send payment link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
