"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { Copy, Loader2, Plus } from "lucide-react"
import toast from "react-hot-toast"
import { DetailSection } from "@/components/detail-pane"
import { Explain } from "@/components/explain"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useAccountId } from "@/hooks/use-account-id"
import { useActiveNumber } from "@/hooks/use-active-number"
import { queryKeys } from "@/hooks/use-queries"
import { useStillHere } from "@/hooks/use-still-here"
import { copyToClipboard as copy } from "@/lib/copy-to-clipboard"
import { getErrorMessage } from "@/lib/errors"
import { OPT_IN_KEYWORDS, buildOptInLink } from "@/lib/opt-in-link"
import { resolveSenderNumbers, type SenderNumber } from "@/lib/resolve-sender-numbers"
import { createTrackedLink } from "@/services/api"
import { OptInScene } from "./opt-in-scene"

/**
 * Two kinds of link. The opt-in one leads because nothing else turns a stranger
 * into someone a campaign may reach: neither an import nor a message to you is
 * consent, but a `wa.me` link filled with a keyword is, with their own message
 * as the record.
 */
export function LinkMaker() {
  const router = useRouter()
  const stillHere = useStillHere()
  const queryClient = useQueryClient()
  const { accountId, resolved: accountResolved, error: accountError } = useAccountId()
  const { active } = useActiveNumber()
  const [numbers, setNumbers] = useState<SenderNumber[]>([])
  const [numbersResolved, setNumbersResolved] = useState(false)
  const [numberId, setNumberId] = useState("")
  const [keyword, setKeyword] = useState<string>(OPT_IN_KEYWORDS[0])
  const [destination, setDestination] = useState("")
  const [creating, setCreating] = useState<"optin" | "custom" | null>(null)

  // Finding a display number can take a sync round-trip, so this owns its own
  // "resolved" flag: an empty list before it finishes is "still looking", not
  // "you have no number", which reads very differently right after onboarding.
  useEffect(() => {
    if (!accountId) return
    let cancelled = false
    setNumbersResolved(false)
    resolveSenderNumbers(accountId).then((found) => {
      if (cancelled) return
      setNumbers(found)
      setNumbersResolved(true)
    })
    return () => {
      cancelled = true
    }
  }, [accountId])

  // Until one is picked, the number being worked on, not the first one added.
  const number =
    numbers.find((n) => n.id === numberId) ?? numbers.find((n) => n.phoneNumberId === active?.phoneNumberId) ?? numbers[0]
  const optIn = number ? buildOptInLink(number.displayPhoneNumber, keyword) : null

  const create = async (dest: string, kind: "optin" | "custom") => {
    if (!accountId) return
    setCreating(kind)
    try {
      const link = await createTrackedLink({ accountId, destination: dest })
      void copy(link.url, "Link")
      await queryClient.invalidateQueries({ queryKey: queryKeys.trackedLinks(accountId) })
      if (stillHere()) router.push(`/dashboard/links/${link.id}`)
    } catch (err) {
      toast.error(getErrorMessage(err) || "Couldn't create the link")
      setCreating(null)
    }
  }

  const blockedReason = accountId
    ? undefined
    : !accountResolved
      ? "Checking your linked accounts…"
      : accountError
        ? "Couldn't check your linked accounts. Reload the page."
        : "Link a WhatsApp Business or Facebook account first."

  return (
    <>
      <DetailSection
        title="Let people say yes themselves"
        description={
          <>
            Put this link in a bio, on a poster, on a receipt. Tapping it opens WhatsApp with one word ready to send. Sending
            it records their <Explain term="opt-in">consent</Explain>.
          </>
        }
      >
        {!number ? (
          accountId && !numbersResolved ? (
            <p className="flex items-center gap-2 text-sm text-foreground-secondary">
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Finding your WhatsApp number…
            </p>
          ) : (
            <p className="text-sm text-foreground-secondary">
              {blockedReason ?? "No registered WhatsApp number on this account yet."}{" "}
              <Link href="/dashboard/whatsapp" className="font-medium text-primary-emphasis underline underline-offset-4">
                Set up a number
              </Link>{" "}
              and the link builds itself.
            </p>
          )
        ) : (
          <div className="space-y-5">
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="optin-number">Your number</Label>
                <Select value={number.id} onValueChange={setNumberId}>
                  <SelectTrigger id="optin-number" className="h-11">
                    <span className="min-w-0 flex-1 truncate text-left">
                      <SelectValue />
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    {numbers.map((n) => (
                      <SelectItem key={n.id} value={n.id}>
                        {n.displayPhoneNumber}
                        {n.verifiedName ? ` - ${n.verifiedName}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="optin-keyword">Word they send</Label>
                <Select value={keyword} onValueChange={setKeyword}>
                  <SelectTrigger id="optin-keyword" className="h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {OPT_IN_KEYWORDS.map((k) => (
                      <SelectItem key={k} value={k}>
                        {k}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {/* A fixed list, not a text box: the backend only counts a
                    keyword that is the entire message. */}
                <p className="text-xs text-foreground-secondary">It only counts when sent on its own.</p>
              </div>
            </div>
            <OptInScene name={number.verifiedName} number={number.displayPhoneNumber} word={keyword} />
            <div className="flex flex-wrap gap-2">
              <Button className="h-11" onClick={() => optIn && void create(optIn, "optin")} disabled={!optIn || creating !== null}>
                {creating === "optin" ? <Loader2 className="animate-spin" /> : <Copy />}
                Create and copy the link
              </Button>
              {optIn && (
                <Button variant="outline" className="h-11" onClick={() => void copy(optIn, "WhatsApp link")}>
                  Copy without counting
                </Button>
              )}
            </div>
            <p className="text-sm text-foreground-secondary">
              The first one counts how many times it was opened, so you can tell which poster works.
            </p>
          </div>
        )}
      </DetailSection>

      <DetailSection
        title="Count clicks on any page"
        description="Paste a page of your own and share the short link instead. This counts visits. It doesn't collect consent."
      >
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault()
            const dest = destination.trim()
            if (dest) void create(dest, "custom")
          }}
        >
          <Input
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="https://your-shop.example/offer"
            aria-label="Page address"
            type="url"
            className="h-11 flex-1"
            disabled={!accountId}
          />
          <Button type="submit" variant="outline" className="h-11" disabled={!destination.trim() || creating !== null}>
            {creating === "custom" ? <Loader2 className="animate-spin" /> : <Plus />}
            Create link
          </Button>
        </form>
      </DetailSection>
    </>
  )
}
