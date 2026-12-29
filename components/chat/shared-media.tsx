"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, ChevronLeft, ChevronRight, ImageOff, Link2, Loader2, MessageSquareText, Play } from "lucide-react"

import { MediaBubble, useMediaSource } from "@/components/chat/media-bubble"
import { LoadFailed } from "@/components/load-failed"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { mapChatRows, type ConversationMessage } from "@/hooks/use-chat-messages"
import { useSharedInChat } from "@/hooks/use-queries"
import { formatDateTimeShort } from "@/lib/format-date"
import { linksIn } from "@/lib/shared-links"
import { cn } from "@/lib/utils"
import type { SharedKind } from "@/services/api"

const KINDS: [SharedKind, string, string][] = [
  ["media", "Media", "Photos and videos from this chat show here."],
  ["docs", "Docs", "Documents from this chat show here."],
  ["links", "Links", "Links from this chat show here."],
]

/** One photo, fetched once it is near the screen; a video only when opened. */
export function MediaTile({ message, accountId, onOpen }: { message: ConversationMessage; accountId: string; onOpen: () => void }) {
  const media = message.media!
  const photo = media.type === "image"
  const { src, state, containerRef } = useMediaSource(media, accountId, photo)
  return (
    <div ref={containerRef} className="aspect-square">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${photo ? "Photo" : "Video"}${media.caption ? `: ${media.caption}` : ""}, ${formatDateTimeShort(message.timestamp.toISOString())}`}
        className="focus-ring flex h-full w-full items-center justify-center overflow-hidden rounded-sm bg-muted text-foreground-secondary"
      >
        {!photo ? (
          <Play className="h-7 w-7 fill-current" aria-hidden />
        ) : state === "error" ? (
          <ImageOff className="h-5 w-5" aria-hidden />
        ) : src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" decoding="async" className="h-full w-full object-cover" />
        ) : null}
      </button>
    </div>
  )
}

function Viewed({ message, accountId }: { message: ConversationMessage; accountId: string }) {
  const media = message.media!
  const { src, state, load } = useMediaSource(media, accountId, false)
  useEffect(load, [load])
  if (state === "error") return <LoadFailed message="This file isn't available any more." onRetry={load} />
  if (!src) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading" />
  return media.type === "video" ? (
    <video src={src} controls autoPlay playsInline className="max-h-full max-w-full" />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={media.caption || "Photo"} className="max-h-full max-w-full object-contain" />
  )
}

/** Everything shared in this chat: photos and videos, documents, links. */
export function SharedMedia({
  conversationId,
  accountId,
  onShowInChat,
  onClose,
}: {
  conversationId: string
  accountId: string
  onShowInChat: (message: { id: string; receivedAt: string }) => void
  onClose: () => void
}) {
  const [kind, setKind] = useState<SharedKind>("media")
  const [openId, setOpenId] = useState<string | null>(null)
  const { data, isPending, isError, refetch, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = useSharedInChat(conversationId, accountId, kind)
  const items = useMemo(() => {
    if (!data) return []
    const rows = mapChatRows(data.pages.flat()).reverse()
    // What the search took for a link may be nothing one can open.
    return kind === "links" ? rows.filter((m) => linksIn(m.media?.caption || m.content).length) : rows
  }, [data, kind])
  const months = useMemo(() => {
    const groups: { name: string; items: ConversationMessage[] }[] = []
    for (const item of items) {
      const name = item.timestamp.toLocaleDateString(undefined, { month: "long", year: "numeric" })
      if (groups.at(-1)?.name === name) groups.at(-1)!.items.push(item)
      else groups.push({ name, items: [item] })
    }
    return groups
  }, [items])

  // The next page once the end is near.
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = end.current
    if (!el || !hasNextPage || isFetchingNextPage || isFetchNextPageError) return
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void fetchNextPage(), { rootMargin: "600px" })
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, items.length])

  const show = (message: ConversationMessage) => onShowInChat({ id: message.id, receivedAt: message.timestamp.toISOString() })
  const toChat = (message: ConversationMessage) => (
    <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Show in chat" title="Show in chat" onClick={() => show(message)}>
      <MessageSquareText className="h-5 w-5" />
    </Button>
  )
  const at = items.findIndex((m) => m.id === openId)
  const open = items[at]
  const step = (by: number) => items[at + by] && setOpenId(items[at + by].id)

  return (
    <aside
      aria-label="Media, links and docs"
      className="absolute inset-0 z-30 flex h-full w-full flex-col border-l border-border-subtle bg-card lg:left-auto lg:w-96 lg:shadow-xl 2xl:static 2xl:z-auto 2xl:shrink-0 2xl:shadow-none"
    >
      <header className="flex min-h-[3.75rem] items-center gap-2 px-2">
        <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Back" onClick={onClose}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h2 className="text-base font-semibold">Media, links and docs</h2>
      </header>
      <div role="group" aria-label="What to show" className="grid grid-cols-3 border-b border-border-subtle">
        {KINDS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={kind === value}
            onClick={() => setKind(value)}
            className={cn("focus-ring min-h-11 border-b-2 text-sm font-medium", kind === value ? "border-primary text-primary-emphasis" : "border-transparent text-foreground-secondary")}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {isPending ? (
          <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading" />
        ) : isError && !data ? (
          <LoadFailed message="Couldn't load these." onRetry={() => void refetch()} />
        ) : !items.length ? (
          <p className="px-6 pt-16 text-center text-sm text-foreground-secondary">{KINDS.find(([value]) => value === kind)![2]}</p>
        ) : (
          months.map((month) => (
            <section key={month.name} className="mb-5">
              <h3 className="mb-2 text-sm font-medium text-foreground-secondary">{month.name}</h3>
              {kind === "media" ? (
                <div className="grid grid-cols-3 gap-1">
                  {month.items.map((m) => m.media && <MediaTile key={m.id} message={m} accountId={accountId} onOpen={() => setOpenId(m.id)} />)}
                </div>
              ) : (
                <ul className="space-y-3">
                  {month.items.map((m) => (
                    <li key={m.id} className="flex items-center gap-1">
                      <div className="min-w-0 flex-1">
                        {kind === "docs" && m.media ? (
                          <MediaBubble media={m.media} accountId={accountId} sentAt={m.timestamp} fromCustomer={m.sender === "them"} />
                        ) : (
                          linksIn(m.media?.caption || m.content).map((link) => (
                            <a key={link} href={link} target="_blank" rel="noopener noreferrer" className="focus-ring flex min-h-11 items-center gap-3 rounded-md">
                              <Link2 className="h-5 w-5 shrink-0 text-foreground-secondary" aria-hidden />
                              <span className="line-clamp-2 min-w-0 text-sm text-primary-emphasis [overflow-wrap:anywhere]">{link}</span>
                            </a>
                          ))
                        )}
                        <p className="mt-1 text-xs text-foreground-secondary">{formatDateTimeShort(m.timestamp.toISOString())}</p>
                      </div>
                      {toChat(m)}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))
        )}
        <div ref={end} className="flex min-h-1 justify-center">
          {isFetchNextPageError ? (
            <Button variant="ghost" className="h-11" onClick={() => void fetchNextPage()}>
              Couldn&apos;t load more. Try again
            </Button>
          ) : isFetchingNextPage ? (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading more" />
          ) : null}
        </div>
      </div>

      {open && (
        <Dialog open onOpenChange={(on) => !on && setOpenId(null)}>
          <DialogContent
            className="flex h-[92svh] max-w-4xl flex-col gap-2 p-3"
            onKeyDown={(e) => {
              // On a video these move along it.
              if ((e.target as HTMLElement).tagName === "VIDEO") return
              if (e.key === "ArrowLeft") step(-1)
              if (e.key === "ArrowRight") step(1)
            }}
          >
            <div className="flex min-h-11 items-center pr-10">
              <DialogTitle className="min-w-0 flex-1 truncate text-sm font-medium">
                {open.sender === "me" ? "You" : "Customer"}, {formatDateTimeShort(open.timestamp.toISOString())}
              </DialogTitle>
              <DialogDescription className="sr-only">A photo or video from this chat. The arrow keys show the next one.</DialogDescription>
              {toChat(open)}
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-lg bg-muted">
              <Viewed key={open.id} message={open} accountId={accountId} />
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Newer" disabled={at <= 0} onClick={() => step(-1)}>
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <p className="max-h-24 min-w-0 flex-1 overflow-y-auto text-center text-sm [overflow-wrap:anywhere]">{open.media?.caption}</p>
              <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Older" disabled={at >= items.length - 1} onClick={() => step(1)}>
                <ChevronRight className="h-5 w-5" />
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </aside>
  )
}
