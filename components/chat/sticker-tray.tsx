"use client"

import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ImagePlus, Loader2, Sticker } from "lucide-react"

import { LoadFailed } from "@/components/load-failed"
import { getErrorMessage } from "@/lib/errors"
import { makeSticker } from "@/lib/shrink-photo"
import { getMediaObjectUrl } from "@/lib/whatsapp-media-cache"
import { listStickers, type ReusableSticker } from "@/services/api"

/** Stickers already sent or received on this number, and a new one from a photo. */
export function StickerTray({
  accountId,
  phoneNumberId,
  onSend,
}: {
  accountId: string
  phoneNumberId: string
  /** One from the tray, or a new file. Rejects with what to tell the user. */
  onSend: (sticker: ReusableSticker | File) => Promise<void>
}) {
  const queryClient = useQueryClient()
  const queryKey = ["stickers", accountId, phoneNumberId]
  const { data, isError, refetch } = useQuery({ queryKey, queryFn: () => listStickers(accountId, phoneNumberId) })
  const picker = useRef<HTMLInputElement>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const send = async (sticker: () => Promise<ReusableSticker | File>) => {
    setSending(true)
    setError(null)
    try {
      await onSend(await sticker())
      void queryClient.invalidateQueries({ queryKey })
    } catch (err) {
      setError(getErrorMessage(err) || "Couldn't send the sticker")
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-2 p-2" aria-busy={sending}>
      {error && <p role="alert" className="px-1 text-sm text-destructive">{error}</p>}
      <div className="grid max-h-72 grid-cols-4 gap-1 overflow-y-auto">
        <button
          type="button"
          disabled={sending}
          onClick={() => picker.current?.click()}
          className="focus-ring flex aspect-square flex-col items-center justify-center gap-1 rounded-md bg-foreground/5 text-xs text-foreground-secondary hover:bg-accent disabled:opacity-50"
        >
          {sending ? <Loader2 className="h-6 w-6 animate-spin" /> : <ImagePlus className="h-6 w-6" aria-hidden />}
          {sending ? "Sending" : "From photo"}
        </button>
        {data?.map((sticker) => (
          <button
            key={sticker.id}
            type="button"
            disabled={sending}
            aria-label="Send sticker"
            onClick={() => void send(async () => sticker)}
            className="focus-ring flex aspect-square items-center justify-center rounded-md p-1 hover:bg-accent disabled:opacity-50"
          >
            <StickerImage id={sticker.content.id} accountId={accountId} />
          </button>
        ))}
      </div>
      {isError ? (
        <LoadFailed message="Couldn't load your stickers." onRetry={() => void refetch()} />
      ) : (
        data?.length === 0 && <p className="px-1 text-sm text-muted-foreground">Stickers you send or receive are kept here.</p>
      )}
      <input
        ref={picker}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Photo for a sticker"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ""
          if (file) void send(() => makeSticker(file))
        }}
      />
    </div>
  )
}

function StickerImage({ id, accountId }: { id?: string; accountId: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let here = true
    if (id) {
      getMediaObjectUrl(id, accountId).then(
        (url) => here && setSrc(url),
        // Its file is gone from WhatsApp: the plain icon stays.
        () => {},
      )
    }
    return () => {
      here = false
    }
  }, [id, accountId])
  if (!src) return <Sticker className="h-8 w-8 text-muted-foreground" aria-hidden />
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className="h-full w-full object-contain" />
}
