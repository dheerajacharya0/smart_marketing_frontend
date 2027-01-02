"use client"

import { LinkedText } from "@/components/linked-text"
import { swallow } from "@/lib/observability"
import { useCallback, useEffect, useRef, useState } from "react"
import { Download, FileText, ImageOff, Loader2, Play, RefreshCw } from "lucide-react"
import { AudioPlayer } from "@/components/chat/audio-player"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import type { MessageMedia } from "@/hooks/use-chat-messages"
import { getMediaObjectUrl } from "@/lib/whatsapp-media-cache"
import { voicePeaks } from "@/lib/voice-peaks"
import { getWhatsappMediaMetadata } from "@/services/api"
import { isPastMetaRetention, metaMediaRetentionDays } from "@/lib/media-expiry"

interface BubbleProps {
  media: MessageMedia
  accountId: string
  /**
   * Set when the message is older than Meta keeps its media: the number of
   * days Meta keeps it. A failed load then says "expired" instead of offering
   * a retry that can never work.
   */
  expiredDays?: number
}

function formatBytes(bytes: number | null | undefined): string | null {
  if (bytes == null || !Number.isFinite(bytes)) return null
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

type LoadState = "idle" | "loading" | "ready" | "error"

// Resolves the displayable URL for a media message: outbound-by-link renders
// the user-supplied public URL directly; everything else goes through the
// authenticated download proxy and an object URL.
export function useMediaSource(media: MessageMedia, accountId: string, autoLoad: boolean) {
  const [src, setSrc] = useState<string | null>(media.link || null)
  const [state, setState] = useState<LoadState>(media.link ? "ready" : "idle")
  const containerRef = useRef<HTMLDivElement>(null)

  const load = useCallback(() => {
    if (media.link) return
    if (!media.id) {
      setState("error")
      return
    }
    setState("loading")
    getMediaObjectUrl(media.id, accountId)
      .then((url) => {
        setSrc(url)
        setState("ready")
      })
      .catch(() => setState("error"))
  }, [media.id, media.link, accountId])

  // Lazy-load: only start fetching bytes once the bubble scrolls into view.
  useEffect(() => {
    // Our own recording is here already when its saved message takes over.
    if (!autoLoad || media.link || !media.id || src) return
    const el = containerRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          load()
          observer.disconnect()
        }
      },
      { rootMargin: "200px" }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [autoLoad, media.id, media.link, load, src])

  return { src, state, load, containerRef }
}

function MediaErrorPlaceholder({
  onRetry,
  className,
  expiredDays,
}: {
  onRetry: () => void
  className: string
  /** Meta has deleted the file; a retry can never work, so don't offer one. */
  expiredDays?: number
}) {
  if (expiredDays) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1 rounded-md bg-muted px-3 text-center text-muted-foreground ${className}`}
      >
        <ImageOff className="h-5 w-5" />
        <span className="text-xs font-medium">Media expired</span>
        <span className="text-[11px] leading-tight">WhatsApp deletes media after {expiredDays} days</span>
      </div>
    )
  }
  return (
    <button
      onClick={onRetry}
      className={`flex flex-col items-center justify-center gap-1 rounded-md bg-muted text-muted-foreground hover:bg-muted/80 ${className}`}
      title="Retry"
    >
      <ImageOff className="h-5 w-5" />
      <span className="text-xs">Media unavailable</span>
      <RefreshCw className="h-3.5 w-3.5" />
    </button>
  )
}

function LoadingPlaceholder({ className }: { className: string }) {
  return (
    <div className={`flex items-center justify-center rounded-md bg-muted ${className}`}>
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </div>
  )
}

function Caption({ media }: { media: MessageMedia }) {
  if (!media.caption) return null
  return <p className="text-sm whitespace-pre-wrap break-words mt-1"><LinkedText text={media.caption} /></p>
}

function ImageBubble({ media, accountId, expiredDays }: BubbleProps) {
  const { src, state, load, containerRef } = useMediaSource(media, accountId, true)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const isSticker = media.type === "sticker"
  const sizeClass = isSticker ? "h-28 w-28" : "h-48 w-64 max-w-full"

  return (
    <div ref={containerRef}>
      {state === "error" ? (
        <MediaErrorPlaceholder onRetry={load} className={sizeClass} expiredDays={expiredDays} />
      ) : state !== "ready" || !src ? (
        <LoadingPlaceholder className={sizeClass} />
      ) : (
        <>
          {/* A sticker does not open; only a real image is a control, and then
              it has to be a button — an `onClick` on the `img` gave keyboard
              users no way to open the full-size view. */}
          {isSticker ? (
            <img
              src={src}
              alt={media.caption || media.type}
              className={`${sizeClass} object-contain`}
            />
          ) : (
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label={media.caption ? `View ${media.caption} full size` : "View image full size"}
              className="focus-ring rounded-md"
            >
              <img
                src={src}
                alt={media.caption || media.type}
                className={`${sizeClass} cursor-pointer rounded-md object-cover`}
              />
            </button>
          )}
          {!isSticker && (
            <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
              <DialogContent className="max-w-3xl p-2">
                <DialogTitle className="sr-only">{media.caption || "Image"}</DialogTitle>
                {/* The caption is the title here, so the description says what
                    the dialog *is* rather than repeating it. */}
                <DialogDescription className="sr-only">
                  Full-size view of an image from this conversation. Press Escape to close.
                </DialogDescription>
                <img src={src} alt={media.caption || "image"} className="max-h-[80vh] w-full object-contain rounded" />
                {media.caption && <p className="text-sm text-center text-muted-foreground">{media.caption}</p>}
              </DialogContent>
            </Dialog>
          )}
        </>
      )}
      {!isSticker && <Caption media={media} />}
    </div>
  )
}

function VideoBubble({ media, accountId, expiredDays }: BubbleProps) {
  const { src, state, load, containerRef } = useMediaSource(media, accountId, false)
  const sizeClass = "h-48 w-64 max-w-full"

  return (
    <div ref={containerRef}>
      {state === "error" ? (
        <MediaErrorPlaceholder onRetry={load} className={sizeClass} expiredDays={expiredDays} />
      ) : state === "ready" && src ? (
        <video src={src} controls autoPlay={!media.link} className={`${sizeClass} rounded-md bg-black`} />
      ) : (
        <button
          onClick={load}
          disabled={state === "loading"}
          className={`flex items-center justify-center rounded-md bg-muted hover:bg-muted/80 ${sizeClass}`}
          title="Load video"
        >
          {state === "loading" ? (
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          ) : (
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-background/80">
              <Play className="h-6 w-6" />
            </span>
          )}
        </button>
      )}
      <Caption media={media} />
    </div>
  )
}

function AudioBubble({ media, accountId, expiredDays }: BubbleProps) {
  // A voice message is small, and shows how long it is before it is played.
  const { src, state, load, containerRef } = useMediaSource(media, accountId, media.voice === true)
  const sizeClass = "h-12 w-64 max-w-full"
  const [peaks, setPeaks] = useState<number[] | null>(null)
  const { id, voice } = media
  useEffect(() => {
    if (!voice || !id || state !== "ready") return
    let here = true
    void voicePeaks(id, accountId).then((found) => here && setPeaks(found))
    return () => {
      here = false
    }
  }, [voice, id, accountId, state])

  return (
    <div ref={containerRef}>
      {state === "error" && expiredDays ? (
        <div className={`flex items-center justify-center gap-2 rounded-md bg-muted px-3 text-xs text-muted-foreground ${sizeClass}`}>
          <ImageOff className="h-4 w-4 shrink-0" />
          Expired: WhatsApp deletes media after {expiredDays} days
        </div>
      ) : state === "error" ? (
        <MediaErrorPlaceholder onRetry={load} className={sizeClass} />
      ) : (
        <AudioPlayer src={src} voice={media.voice} loading={state === "loading"} onLoad={load} peaks={peaks} />
      )}
    </div>
  )
}

function DocumentBubble({ media, accountId, expiredDays }: BubbleProps) {
  const [fileSize, setFileSize] = useState<number | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  // Metadata (file size) is a cheap JSON call — fetch when visible.
  useEffect(() => {
    if (!media.id) return
    const el = containerRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          getWhatsappMediaMetadata(media.id!, accountId)
            .then((res) => {
              if (res?.file_size != null) setFileSize(Number(res.file_size))
            })
            .catch(swallow("components/chat/media-bubble.tsx"))
          observer.disconnect()
        }
      },
      { rootMargin: "200px" }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [media.id, accountId])

  const handleDownload = async () => {
    setError(false)
    try {
      let url = media.link
      if (!url) {
        if (!media.id) throw new Error("no media id")
        setDownloading(true)
        url = await getMediaObjectUrl(media.id, accountId)
      }
      const a = document.createElement("a")
      a.href = url
      a.download = media.filename || "document"
      a.target = "_blank"
      a.click()
    } catch {
      setError(true)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div ref={containerRef}>
      <button
        onClick={handleDownload}
        disabled={downloading}
        className="flex h-16 w-64 max-w-full items-center gap-3 rounded-md bg-muted p-3 text-left hover:bg-muted/80"
      >
        {error ? <ImageOff className="h-6 w-6 shrink-0 text-muted-foreground" /> : <FileText className="h-6 w-6 shrink-0" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{media.filename || "Document"}</span>
          <span className="block text-xs text-muted-foreground">
            {error
              ? expiredDays
                ? `Expired: WhatsApp deletes media after ${expiredDays} days`
                : "Media unavailable: tap to retry"
              : formatBytes(fileSize) || "Document"}
          </span>
        </span>
        {downloading ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
        ) : (
          <Download className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
      </button>
      <Caption media={media} />
    </div>
  )
}

export function MediaBubble({
  media,
  accountId,
  sentAt,
  fromCustomer,
}: {
  media: MessageMedia
  accountId: string
  /** When the message was sent or received. */
  sentAt?: Date
  /** Meta keeps customer-sent media 7 days, media we sent 30. */
  fromCustomer: boolean
}) {
  const props: BubbleProps = {
    media,
    accountId,
    expiredDays: isPastMetaRetention(sentAt, fromCustomer)
      ? metaMediaRetentionDays(fromCustomer)
      : undefined,
  }
  switch (media.type) {
    case "image":
    case "sticker":
      return <ImageBubble {...props} />
    case "video":
      return <VideoBubble {...props} />
    case "audio":
      return <AudioBubble {...props} />
    case "document":
      return <DocumentBubble {...props} />
    default:
      return null
  }
}
