"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Copy, Link2, Loader2, Plus, SendHorizontal } from "lucide-react"
import toast from "react-hot-toast"
import { copyToClipboard as copy } from "@/lib/copy-to-clipboard"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Bundle } from "@/components/bundle"
import { LoadFailed } from "@/components/load-failed"
import { OpenList, OpenListSkeleton } from "@/components/open-list"
import { useCampaigns } from "@/hooks/use-queries"
import { groupLinks } from "@/lib/link-groups"
import { EmptyState } from "@/components/empty-state"
import { Explain } from "@/components/explain"
import { PageHeader } from "@/components/page-header"
import { useAccountId } from "@/hooks/use-account-id"
import { useActiveNumber } from "@/hooks/use-active-number"
import { getErrorMessage } from "@/lib/errors"
import { formatDate } from "@/lib/format-date"
import { OPT_IN_KEYWORDS, buildOptInLink } from "@/lib/opt-in-link"
import { resolveSenderNumbers, type SenderNumber } from "@/lib/resolve-sender-numbers"
import { createTrackedLink, listTrackedLinks, type TrackedLink } from "@/services/api"

/**
 * Tracked links, and the one link that grows the list.
 *
 * `POST /links` and `GET /links` have existed on the backend the whole time
 * with nothing calling them from the UI, so campaign links could be minted but
 * never read, and no link could be made by hand.
 *
 * The opt-in builder is the reason this page leads with it rather than with a
 * URL field. Importing a list does not create consent, and neither does someone
 * messaging you — the backend creates inbound contacts opted *out* on purpose.
 * A `wa.me` link prefilled with a keyword is the only thing that turns a
 * stranger into a contact a campaign may reach, and it does it with their own
 * message as the record.
 */

export default function LinksPage() {
  const { accountId, resolved: accountResolved, error: accountError } = useAccountId()
  const { active } = useActiveNumber()
  const [usableNumbers, setUsableNumbers] = useState<SenderNumber[]>([])
  const [numbersResolved, setNumbersResolved] = useState(false)

  const [links, setLinks] = useState<TrackedLink[]>([])
  const [total, setTotal] = useState(0)
  const { data: campaigns } = useCampaigns(accountId)
  const [isLoading, setIsLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [numberId, setNumberId] = useState<string>("")
  const [keyword, setKeyword] = useState<string>(OPT_IN_KEYWORDS[0])
  const [destination, setDestination] = useState("")
  const [creating, setCreating] = useState<"optin" | "custom" | null>(null)

  const fetchLinks = useCallback(() => {
    if (!accountId) return
    setIsLoading(true)
    listTrackedLinks(accountId, 100, 0)
      .then((res) => {
        setLinks(Array.isArray(res.links) ? res.links : [])
        setTotal(res.total ?? 0)
        setLoadError(null)
      })
      // A failure here is not an empty list — say which, or the page claims you
      // have no links when the request simply didn't land.
      .catch((err) => setLoadError(getErrorMessage(err) || "Couldn't load your links"))
      .finally(() => setIsLoading(false))
  }, [accountId])

  useEffect(fetchLinks, [fetchLinks])

  // Resolving a display number can take a sync round-trip, so this owns its own
  // "resolved" flag — an empty list before it finishes is "still looking", not
  // "you have no number", and those two read very differently to someone who
  // just finished onboarding.
  useEffect(() => {
    if (!accountId) return
    let cancelled = false
    setNumbersResolved(false)
    resolveSenderNumbers(accountId).then((found) => {
      if (cancelled) return
      setUsableNumbers(found)
      setNumbersResolved(true)
    })
    return () => {
      cancelled = true
    }
  }, [accountId])

  useEffect(() => {
    if (numberId || usableNumbers.length === 0) return
    // Default to the number being worked on, not the first one added.
    const preferred = usableNumbers.find((n) => n.phoneNumberId === active?.phoneNumberId)
    setNumberId((preferred ?? usableNumbers[0]).id)
  }, [usableNumbers, numberId, active?.phoneNumberId])

  const selectedNumber = usableNumbers.find((n) => n.id === numberId)
  const optInDestination = selectedNumber?.displayPhoneNumber
    ? buildOptInLink(selectedNumber.displayPhoneNumber, keyword)
    : null

  const create = async (dest: string, kind: "optin" | "custom") => {
    if (!accountId) return
    setCreating(kind)
    try {
      const link = await createTrackedLink({ accountId, destination: dest })
      copy(link.url, "Link")
      if (kind === "custom") setDestination("")
      fetchLinks()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Couldn't create the link")
    } finally {
      setCreating(null)
    }
  }

  const groups = groupLinks(links)
  const mostClicks = Math.max(0, ...groups.map((g) => g.clicks))
  const campaignName = (id: string) => campaigns?.find((c) => c.id === id)?.name

  const blockedReason = accountId
    ? undefined
    : !accountResolved
      ? "Checking your linked accounts…"
      : accountError
        ? "Couldn't check your linked accounts. Reload the page."
        : "Link a WhatsApp Business or Facebook account first."

  return (
    <div className="space-y-12">
      <PageHeader title="Links" description="Short links you can measure, and the one that grows your list." />

      <section aria-labelledby="optin-title" className="grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-14">
        <div className="space-y-5">
          <div>
            <h2 id="optin-title" className="text-2xl">
              Let people say yes themselves
            </h2>
            <p className="mt-2 max-w-[60ch] text-foreground-secondary">
              Put this link in a bio, on a poster, on a receipt. Tapping it opens WhatsApp with one word ready to send.
              Sending it records their <Explain term="opt-in">consent</Explain>.
            </p>
          </div>

          {usableNumbers.length === 0 ? (
            accountId && !numbersResolved ? (
              <p className="flex items-center gap-2 text-sm text-foreground-secondary">
                <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Finding your WhatsApp number…
              </p>
            ) : (
              <p className="text-sm text-foreground-secondary">
                {blockedReason ?? "No registered WhatsApp number on this account yet."}{" "}
                <Link href="/dashboard/whatsapp" className="font-medium text-primary underline underline-offset-4">
                  Set up a number
                </Link>{" "}
                and the link builds itself.
              </p>
            )
          ) : (
            <>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="optin-number">Your number</Label>
                  <Select value={numberId} onValueChange={setNumberId}>
                    <SelectTrigger id="optin-number" className="h-11">
                      <span className="min-w-0 flex-1 truncate text-left">
                        <SelectValue />
                      </span>
                    </SelectTrigger>
                    <SelectContent>
                      {usableNumbers.map((n) => (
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
                  {/* The backend only counts a keyword when it is the entire
                      message, so this is a fixed list rather than a text box:
                      "START, saw your poster" would record nothing. */}
                  <p className="text-xs text-foreground-secondary">It only counts when sent on its own.</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  className="h-11"
                  onClick={() => optInDestination && create(optInDestination, "optin")}
                  disabled={!optInDestination || creating !== null}
                >
                  {creating === "optin" ? <Loader2 className="animate-spin" /> : <Copy />}
                  Create and copy the link
                </Button>
                {optInDestination && (
                  <Button variant="outline" className="h-11" onClick={() => copy(optInDestination, "WhatsApp link")}>
                    Copy without counting
                  </Button>
                )}
              </div>
              <p className="max-w-[60ch] text-sm text-foreground-secondary">
                The first one counts how many times it was opened, so you can tell which poster works.
              </p>
            </>
          )}
        </div>

        <OptInScene number={selectedNumber} keyword={keyword} />
      </section>

      <section aria-labelledby="track-title" className="border-t border-border-subtle pt-8">
        <h2 id="track-title" className="text-xl">
          Count clicks on any page
        </h2>
        <p className="mt-1 max-w-[60ch] text-sm text-foreground-secondary">
          Paste a page of your own and share the short link instead. This counts visits. It doesn&apos;t collect consent.
        </p>
        <form
          className="mt-4 flex max-w-3xl flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault()
            const dest = destination.trim()
            if (dest) create(dest, "custom")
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
      </section>

      <section aria-labelledby="links-title">
        <h2 id="links-title" className="text-xl">
          Your links
        </h2>
        {links.length > 0 && (
          <p className="mb-2 mt-1 text-sm text-foreground-secondary">
            {total > links.length ? `Your latest ${links.length} of ${total.toLocaleString()} short links. ` : ""}A campaign
            makes one link per person, so each campaign is one line here.
          </p>
        )}
        {!accountResolved || isLoading ? (
          <OpenListSkeleton rows={3} className="h-4" />
        ) : loadError ? (
          <LoadFailed message={`${loadError}. Nothing has been deleted.`} onRetry={fetchLinks} />
        ) : groups.length === 0 ? (
          <EmptyState
            plain
            icon={Link2}
            title="No links yet"
            description="Create an opt-in link above, or turn on link tracking when you send a campaign."
          />
        ) : (
          <OpenList label="Your links">
            {groups.map((group) => (
              <li
                key={group.key}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-5 md:grid-cols-[5rem_9rem_minmax(0,1fr)_auto] md:gap-x-6"
              >
                <p className="min-w-12 text-right">
                  <span className="block font-display text-3xl font-semibold leading-none">{group.clicks.toLocaleString()}</span>
                  <span className="text-sm text-foreground-secondary">{group.clicks === 1 ? "click" : "clicks"}</span>
                </p>
                <Bundle value={group.clicks} max={mostClicks} className="hidden md:block" />
                <div className="min-w-0 md:col-start-3">
                  <h3 className="truncate text-base font-medium" title={group.destination}>
                    {readable(group.destination)}
                  </h3>
                  <p className="break-words text-sm text-foreground-secondary">
                    {group.campaignId ? (
                      <>
                        <Link
                          href={`/dashboard/campaigns/${group.campaignId}`}
                          className="font-medium text-primary underline-offset-4 hover:underline"
                        >
                          {campaignName(group.campaignId) ?? "Campaign"}
                        </Link>
                        {`, opened by ${group.opened} of ${group.links}`}
                      </>
                    ) : (
                      <span className="font-mono text-xs">{group.url?.replace(/^https?:\/\//, "")}</span>
                    )}
                  </p>
                  <p className="text-sm text-foreground-secondary">
                    {group.lastClickedAt ? `Last click ${formatDate(group.lastClickedAt)}` : "Not clicked yet"}
                  </p>
                </div>
                {group.url && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11 rounded-full"
                    aria-label={`Copy the short link to ${readable(group.destination)}`}
                    onClick={() => copy(group.url as string, "Link")}
                  >
                    <Copy />
                  </Button>
                )}
              </li>
            ))}
          </OpenList>
        )}
      </section>
    </div>
  )
}

/** An address without the parts nobody reads. An opt-in link says what it does instead. */
function readable(destination: string): string {
  const optIn = destination.match(/^https:\/\/wa\.me\/(\d+)\?text=(.+)$/)
  if (optIn) {
    try {
      return `Opens a chat with +${optIn[1]}, ready to send "${decodeURIComponent(optIn[2].replace(/\+/g, " "))}"`
    } catch {
      // A malformed address still reads fine as it is.
    }
  }
  return destination.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")
}

/** What a person sees after tapping the opt-in link: your chat, the word typed, one tap to go. */
function OptInScene({ number, keyword }: { number: SenderNumber | undefined; keyword: string }) {
  return (
    <div aria-hidden className="relative mx-auto flex h-80 w-full max-w-md flex-col overflow-hidden rounded-xl bg-muted shadow-lg">
      <div className="flex items-center gap-3 bg-whatsapp-dark px-4 py-3 text-stage-paper">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-stage-paper/20 font-semibold">
          {(number?.verifiedName ?? "Y").charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-medium">{number?.verifiedName || "Your business"}</span>
          <span className="block truncate text-sm opacity-90">{number?.displayPhoneNumber ?? "Your WhatsApp number"}</span>
        </span>
      </div>
      <div className="relative flex-1">
        <span className="doodle-wallpaper absolute inset-0" />
      </div>
      <div className="relative flex items-center gap-2 p-3">
        <span className="flex h-12 min-w-0 flex-1 items-center rounded-full bg-surface-2 px-5 font-medium shadow-sm">{keyword}</span>
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-whatsapp-dark text-stage-paper shadow-sm">
          <SendHorizontal className="h-5 w-5" />
        </span>
      </div>
    </div>
  )
}
