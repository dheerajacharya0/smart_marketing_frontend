"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { Bot, ChevronRight, ExternalLink, MessageSquare, Target, Users } from "lucide-react"

import { LinesSkeleton } from "@/components/ui/skeleton"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { ShareBar } from "@/components/share-bar"
import { LoadFailed } from "@/components/load-failed"
import { DetailSection } from "@/components/detail-pane"
import { ListSkeleton } from "@/components/list-pane"
import { COVERS_ROW } from "@/components/open-list"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/components/empty-state"
import { Figures, SheetPage } from "@/components/sheet-page"
import { useAccountId } from "@/hooks/use-account-id"
import { useAdClicks, useAds } from "@/hooks/use-queries"
import { adLabel } from "@/lib/ads"
import { getErrorMessage } from "@/lib/errors"
import { formatDate, formatDateTime } from "@/lib/format-date"
import { adStarterId } from "@/lib/segment-starters"
import type { AdClick, AdSummary } from "@/services/api"

const PERIODS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "365", label: "Last 12 months" },
] as const

/**
 * Click-to-WhatsApp ads: which ads start chats, and who they brought in.
 *
 * Nothing here needs the Facebook ads account. Meta stamps the ad onto the
 * first message of a chat it started (`referral`), and the backend records it,
 * so this works for every ad the business runs, from Ads Manager or a boosted
 * post, with no extra permission.
 */
export default function AdsPage() {
  const { accountId, resolved, error: accountError, retry: retryAccount } = useAccountId()
  const [days, setDays] = useState(30)
  const [openAd, setOpenAd] = useState<AdSummary | null>(null)

  const { data: ads, isLoading, error, refetch } = useAds(accountId, days)

  const totals = useMemo(() => {
    const rows = ads ?? []
    return {
      ads: rows.length,
      chats: rows.reduce((sum, ad) => sum + ad.clicks, 0),
      // Summed per ad, so one person who came from two ads counts twice. Said
      // so beside the figure rather than presented as a unique count.
      people: rows.reduce((sum, ad) => sum + ad.contacts, 0),
    }
  }, [ads])

  const rows = useMemo(() => [...(ads ?? [])].sort((a, b) => b.clicks - a.clicks), [ads])

  if (resolved && !accountId) {
    return (
      <SheetPage title="Ads">
        <DetailSection wide>
          {accountError ? (
            <LoadFailed message="Couldn't load your account. Your ads keep running." onRetry={() => void retryAccount()} />
          ) : (
            <EmptyState
              plain
              icon={Target}
              title="No connected account yet"
              description="Link a WhatsApp account and the ads that bring you chats show up here."
              action={
                <Button asChild>
                  <Link href="/dashboard/whatsapp">Connect WhatsApp</Link>
                </Button>
              }
            />
          )}
        </DetailSection>
      </SheetPage>
    )
  }

  return (
    <>
      <SheetPage
        title="Ads"
        line="Chats started from your Click-to-WhatsApp ads and boosted posts, and who they brought in."
        actions={
          <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
            <SelectTrigger className="h-11 w-44" aria-label="Period">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIODS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      >
        {rows.length > 0 && (
          <DetailSection wide>
            <Figures
              figures={[
                { value: totals.chats.toLocaleString(), label: "Chats started" },
                { value: totals.people.toLocaleString(), label: "People, counted once per ad" },
                { value: totals.ads.toLocaleString(), label: totals.ads === 1 ? "Ad that brought chats" : "Ads that brought chats" },
              ]}
            />
          </DetailSection>
        )}

        <DetailSection wide title={rows.length > 0 ? "Your ads" : undefined}>
          {!resolved || isLoading ? (
            <ListSkeleton label="Loading your ads" />
          ) : error && !ads ? (
            <LoadFailed message={getErrorMessage(error, "Couldn't load your ads.")} onRetry={() => void refetch()} />
          ) : rows.length === 0 ? (
            <EmptyState
              plain
              icon={Target}
              title="No chats from ads in these dates"
              description={
                <>
                  When someone taps a Click-to-WhatsApp ad or a boosted post with a WhatsApp button and messages you, the ad
                  shows up here with everyone it brought in. Try a longer range for older ones.
                </>
              }
              hint="Run the ad from Meta Ads Manager with WhatsApp as the destination and pick this number."
            />
          ) : (
            <ul aria-label="Your ads, most chats first" className="divide-y divide-border-subtle">
              {rows.map((ad) => (
                <li
                  key={ad.adKey}
                  className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 py-3 transition-colors duration-fast hover:bg-accent sm:gap-x-5 md:grid-cols-[auto_minmax(0,1fr)_minmax(8rem,18rem)_6rem_auto] md:px-2"
                >
                  <AdThumb url={ad.thumbnailUrl} />
                  <div className="min-w-0">
                    <h3 className="text-base leading-snug">
                      <button type="button" onClick={() => setOpenAd(ad)} className={cn(COVERS_ROW, "line-clamp-2")}>
                        {adLabel(ad)}
                      </button>
                    </h3>
                    <p className="mt-0.5 text-sm text-foreground-secondary">
                      {ad.sourceType === "post" ? "Boosted post" : "Ad"}
                      {ad.mediaType ? `, ${ad.mediaType}` : ""}. Last chat {formatDate(ad.lastClickAt)}
                    </p>
                  </div>
                  <ShareBar value={ad.clicks} max={rows[0].clicks} className="hidden md:block" />
                  <p className="text-right">
                    <span className="block text-xl font-semibold leading-tight tabular-nums">{ad.clicks.toLocaleString()}</span>
                    <span className="text-sm text-foreground-secondary">{ad.clicks === 1 ? "chat" : "chats"}</span>
                  </p>
                  <ChevronRight aria-hidden className="hidden h-5 w-5 text-foreground-secondary md:block" />
                </li>
              ))}
            </ul>
          )}
        </DetailSection>
      </SheetPage>

      <AdSheet accountId={accountId} ad={openAd} days={days} onClose={() => setOpenAd(null)} />
    </>
  )
}

function AdSheet({
  accountId,
  ad,
  days,
  onClose,
}: {
  accountId: string | null
  ad: AdSummary | null
  days: number
  onClose: () => void
}) {
  const { data: clicks, isLoading, error } = useAdClicks(accountId, ad?.adKey, days)

  return (
    <Sheet open={Boolean(ad)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto sm:max-w-lg">
        {ad && (
          <>
            <SheetHeader>
              <SheetTitle className="pr-6">{adLabel(ad)}</SheetTitle>
              <SheetDescription>
                {ad.clicks} {ad.clicks === 1 ? "chat" : "chats"} from {ad.contacts}{" "}
                {ad.contacts === 1 ? "person" : "people"} · first on {formatDate(ad.firstClickAt)}
              </SheetDescription>
            </SheetHeader>

            {ad.body && <p className="whitespace-pre-line text-sm text-muted-foreground">{ad.body}</p>}

            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm">
                <Link href={`/dashboard/segments/new?starter=${encodeURIComponent(adStarterId(ad.adKey))}`}>
                  <Users className="mr-2 h-4 w-4" /> Build an audience
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/dashboard/automation">
                  <Bot className="mr-2 h-4 w-4" /> Auto-reply to this ad
                </Link>
              </Button>
              {ad.sourceUrl && /^https?:\/\//i.test(ad.sourceUrl) && (
                <Button asChild size="sm" variant="ghost">
                  <a href={ad.sourceUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="mr-2 h-4 w-4" /> View ad
                  </a>
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              For an auto-reply, add a rule with &ldquo;Someone messages from an ad&rdquo; and tick
              this ad.
            </p>

            <div className="space-y-2">
              <h3 className="text-sm font-medium">People who messaged</h3>
              {isLoading ? (
                <LinesSkeleton label="Loading who messaged" />
              ) : error ? (
                <p className="text-sm text-destructive">
                  {getErrorMessage(error, "Couldn't load who messaged from this ad.")}
                </p>
              ) : (clicks ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">Nobody in this period.</p>
              ) : (
                <ul className="divide-y divide-border-subtle border-y border-border-subtle">
                  {(clicks ?? []).map((click, index) => (
                    // waId + time can repeat (two ad messages in one second); the
                    // index keeps the key unique in a list that never reorders.
                    <ClickRow key={`${click.contactWaId}-${click.clickedAt}-${index}`} click={click} />
                  ))}
                </ul>
              )}
              {(clicks?.length ?? 0) >= 100 && (
                <p className="text-xs text-muted-foreground">Showing the latest 100.</p>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

/**
 * The ad's image. Meta's CDN urls are signed and expire, so an older ad's
 * thumbnail will 404; that falls back to the placeholder instead of a broken
 * image icon. Not next/image: the host is Meta's, and would need allowlisting.
 */
function AdThumb({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false)
  const safe = url && /^https:\/\//i.test(url) ? url : null
  if (!safe || failed) {
    return (
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-muted sm:h-16 sm:w-16">
        <Target className="h-6 w-6 text-muted-foreground" />
      </div>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={safe}
      alt=""
      className="h-14 w-14 shrink-0 rounded-lg object-cover sm:h-16 sm:w-16"
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}

function ClickRow({ click }: { click: AdClick }) {
  const who = click.contactName || `+${click.contactWaId}`
  return (
    <li className="flex items-center justify-between gap-3 py-3 text-sm">
      <div className="min-w-0">
        <p className="truncate font-medium">{who}</p>
        <p className="text-xs text-muted-foreground">
          {click.contactName ? `+${click.contactWaId} · ` : ""}
          {formatDateTime(click.clickedAt)}
        </p>
      </div>
      {click.conversationId ? (
        <Button asChild size="sm" variant="ghost">
          <Link href={`/dashboard/chat/${click.conversationId}`} aria-label={`Open the chat with ${who}`}>
            <MessageSquare className="h-4 w-4" />
          </Link>
        </Button>
      ) : (
        <Badge variant="outline">No chat</Badge>
      )}
    </li>
  )
}
