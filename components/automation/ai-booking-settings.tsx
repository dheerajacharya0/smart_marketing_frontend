"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { getErrorMessage } from "@/lib/errors"
import { testAiBookingLookup, type AiAutoReplySettings, type AiBookingLookupTest } from "@/services/api"

interface Props {
  accountId: string
  phoneNumberId: string
  settings: AiAutoReplySettings
  bookingUrl: string
  onBookingUrlChange: (value: string) => void
  lookup: boolean
  onLookupChange: (value: boolean) => void
}

/** Why a lookup found nothing, as the owner reads it. */
export const LOOKUP_PROBLEMS: Record<NonNullable<AiBookingLookupTest["reason"]>, string> = {
  unavailable: "Live availability isn't running on our side right now. Customers get the link meanwhile.",
  busy: "Too many pages are being read right now. Try again in a minute.",
  blocked:
    "Your booking page didn't let the AI read it (it blocked automated visits or asked for a CAPTCHA). Customers get the link instead. Your booking provider may be able to allow it.",
  refused: "This link leads to an address the AI isn't allowed to open.",
  failed: "Your booking page didn't load or showed nothing to read. Try again, or check the link opens in a browser.",
}

/**
 * The business's online booking page: the AI sends it with each customer's
 * date(s) filled in, and, when switched on, reads it for those dates and
 * answers with what's free and the prices. Any business that takes
 * bookings online: rooms, tables, appointments, tours.
 */
export function AiBookingSettings({
  accountId,
  phoneNumberId,
  settings,
  bookingUrl,
  onBookingUrlChange,
  lookup,
  onLookupChange,
}: Props) {
  const [testing, setTesting] = useState(false)
  const [test, setTest] = useState<AiBookingLookupTest | null>(null)
  const [testError, setTestError] = useState<string | null>(null)

  const example = settings.bookingLinkExample
  const exampleShown = example && bookingUrl.trim() === settings.bookingUrl
  const lookupShown = settings.bookingLookupAvailable === true && settings.bookingLookup !== undefined
  const hasLink = bookingUrl.trim() !== ""

  const runTest = async () => {
    setTesting(true)
    setTest(null)
    setTestError(null)
    try {
      setTest(await testAiBookingLookup(phoneNumberId, accountId, bookingUrl))
    } catch (err) {
      setTestError(getErrorMessage(err, "Couldn't read your booking page"))
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={`ai-booking-${phoneNumberId}`}>Online booking link (optional)</Label>
      <Input
        id={`ai-booking-${phoneNumberId}`}
        type="url"
        inputMode="url"
        value={bookingUrl}
        maxLength={500}
        onChange={(e) => {
          onBookingUrlChange(e.target.value)
          setTest(null)
          setTestError(null)
        }}
        placeholder="https://"
      />
      <p className="text-xs text-muted-foreground">
        If customers can book online (rooms, tables, appointments, tours), search a date on your booking page and
        paste the address here. When a customer gives their date, the AI sends this link with it filled in, so they see
        what&apos;s free and the prices, and can book.
      </p>
      {exampleShown &&
        (example.filled ? (
          <p className="break-all text-xs text-muted-foreground">
            A customer asking about {shortDate(example.checkin)}
            {example.checkout ? ` to ${shortDate(example.checkout)}` : ""}
            {example.adults ? `, ${example.adults} people` : ""}, gets:{" "}
            <a href={example.url} target="_blank" rel="noopener noreferrer" className="text-primary underline">
              {example.url}
            </a>
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Customers&apos; dates can&apos;t be filled into this link, so they get it as it is. Search a date (or a
            check-in and check-out) on your booking page first, then copy the address from there.
          </p>
        ))}

      {lookupShown && (
        <div className="space-y-2 rounded-md border p-3">
          <div className="flex items-center gap-3">
            <Switch
              id={`ai-booking-lookup-${phoneNumberId}`}
              checked={lookup}
              onCheckedChange={onLookupChange}
              disabled={!hasLink && !lookup}
            />
            <Label htmlFor={`ai-booking-lookup-${phoneNumberId}`}>Check live availability on this page</Label>
          </div>
          <p className="text-xs text-muted-foreground">
            The AI opens your booking page for the customer&apos;s date and answers right in the chat with what&apos;s
            free and the prices it shows, then asks which one they&apos;d like so your team can confirm. The link is
            added only when the customer asks for it. If the page can&apos;t be read, the customer gets the link
            instead.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void runTest()}
              disabled={testing || !hasLink}
            >
              {testing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Test lookup
            </Button>
            <span className="text-xs text-muted-foreground">Reads your page for a booking a week from today.</span>
          </div>
          {testError && <p role="alert" className="text-xs text-destructive">{testError}</p>}
          {test &&
            (test.ok ? (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">
                  The AI read your page for {shortDate(test.checkin)}
                  {test.checkout ? ` to ${shortDate(test.checkout)}` : ""}
                  {test.adults ? `, ${test.adults} people` : ""}. It answers customers from this:
                </p>
                <pre
                  aria-label="What the AI read"
                  className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-2 text-xs"
                >
                  {test.text}
                </pre>
              </div>
            ) : (
              <p className="text-xs text-destructive">{test.reason ? LOOKUP_PROBLEMS[test.reason] : null}</p>
            ))}
        </div>
      )}
    </div>
  )
}

/** "6 Jan" from "2027-01-06". */
export function shortDate(ymd: string): string {
  const date = new Date(`${ymd}T00:00:00`)
  return Number.isNaN(date.getTime()) ? ymd : date.toLocaleDateString("en-IN", { day: "numeric", month: "short" })
}
