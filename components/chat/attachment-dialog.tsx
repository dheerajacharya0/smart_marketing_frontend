"use client"

import { useEffect, useState } from "react"
import { FileText, Loader2, Music, Plus, SendHorizontal, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { getErrorMessage } from "@/lib/errors"
import { focusItself } from "@/lib/focus-itself"
import { checkMediaFile, formatBytes, MAX_FILES, supportedMediaSummary, type MediaCategory } from "@/lib/media-upload"
import { cn } from "@/lib/utils"
import { uploadWhatsappMedia, type WhatsappMediaType } from "@/services/api"

type LinkType = Exclude<WhatsappMediaType, "sticker">

const TYPE_LABELS: Record<MediaCategory, string> = { image: "photo", video: "video", document: "document", audio: "audio", sticker: "sticker" }
const CAPTION_TYPES: MediaCategory[] = ["image", "video", "document"]

function httpUrl(value: string): URL | null {
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:" ? url : null
  } catch {
    return null
  }
}

/** What a link most likely leads to, by its ending. */
function typeOfLink(url: URL | null): LinkType | null {
  const ending = /\.([a-z0-9]+)$/i.exec(url?.pathname ?? "")?.[1]?.toLowerCase() ?? ""
  if (/^(jpe?g|png)$/.test(ending)) return "image"
  if (/^(mp4|3gp)$/.test(ending)) return "video"
  if (/^(mp3|ogg|opus|m4a|aac|amr)$/.test(ending)) return "audio"
  return /^(pdf|docx?|xlsx?|pptx?|txt)$/.test(ending) ? "document" : null
}

export interface PickedFile {
  id: string
  /** Already made to fit where that was possible. */
  file: File
}

/** A small picture of one of several files, to go to it or take it out. */
function Thumb({ file, current, disabled, onOpen, onRemove }: { file: File; current: boolean; disabled: boolean; onOpen: () => void; onRemove: () => void }) {
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(() => {
    if (!file.type.startsWith("image/")) return
    const made = URL.createObjectURL(file)
    setPreview(made)
    return () => URL.revokeObjectURL(made)
  }, [file])
  return (
    <span className="relative shrink-0">
      <button
        type="button"
        aria-label={`Show ${file.name}`}
        aria-current={current}
        disabled={disabled}
        onClick={onOpen}
        className={cn("focus-ring flex h-14 w-14 items-center justify-center overflow-hidden rounded-lg border-2 bg-muted", current ? "border-primary" : "border-transparent")}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <FileText className="h-6 w-6 text-foreground-secondary" aria-hidden />
        )}
      </button>
      {current && !disabled && (
        <button type="button" aria-label={`Remove ${file.name}`} onClick={onRemove} className="focus-ring absolute inset-0 m-auto flex h-11 w-11 items-center justify-center rounded-full">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white">
            <X className="h-4 w-4" />
          </span>
        </button>
      )}
    </span>
  )
}

/**
 * A last look at files before they go out, each with room for a caption. Or,
 * with none, a link to one that is already online.
 *
 * The bytes go to Meta for a media id and that is sent, so the file never has
 * to be public. What kind it is comes from the file itself.
 */
export function AttachmentDialog({
  files,
  preparing = false,
  onAdd,
  onRemove,
  onClose,
  accountId,
  phoneNumberId,
  onSend,
}: {
  /** Null to send a link. */
  files: PickedFile[] | null
  /** More of them are on their way. */
  preparing?: boolean
  onAdd?: (files: File[]) => void
  /** Taken out, or sent. */
  onRemove?: (id: string) => void
  onClose: () => void
  accountId: string
  phoneNumberId: string
  /** Rejects with an Error whose message is shown. */
  onSend: (details: { type: WhatsappMediaType; link?: string; mediaId?: string; caption?: string; filename?: string }, first: boolean) => Promise<void>
}) {
  const [captions, setCaptions] = useState<Record<string, string>>({})
  const [openId, setOpenId] = useState<string | null>(null)
  const picked = files?.find((f) => f.id === openId) ?? files?.[0]
  const file = picked?.file ?? null
  const caption = captions[picked?.id ?? "link"] ?? ""
  const several = (files?.length ?? 0) > 1 || preparing
  /** "2 of 5", while they go out. */
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const [link, setLink] = useState("")
  const [linkType, setLinkType] = useState<LinkType | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(() => {
    if (!file) return
    const made = URL.createObjectURL(file)
    setPreview(made)
    return () => URL.revokeObjectURL(made)
  }, [file])

  const problemOf = (file: File) => {
    const check = checkMediaFile(file)
    return check ? check.error : `WhatsApp can't send that file type. Supported: ${supportedMediaSummary()}.`
  }
  const url = file ? null : httpUrl(link.trim())
  const type: MediaCategory = (file && checkMediaFile(file)?.category) ?? linkType ?? typeOfLink(url) ?? "image"
  // The one on screen, or else another that stops them all from going.
  const badFile = file && problemOf(file) ? picked : files?.find((f) => problemOf(f.file))
  const badReason = badFile && problemOf(badFile.file)
  const fileProblem = badReason && several ? `${badFile.file.name}: ${badReason} Remove it to send the rest.` : badReason
  const ready = files ? files.length > 0 && !preparing && !badFile : !!url

  const send = async () => {
    if (!ready || sending) return
    setSending(true)
    setError(null)
    const extras = (type: MediaCategory, key: string, filename?: string) => ({
      ...(CAPTION_TYPES.includes(type) && captions[key]?.trim() && { caption: captions[key].trim() }),
      // Shown to the customer as the document's name.
      ...(type === "document" && filename && { filename }),
    })
    try {
      // One after another, so they arrive in this order. Each that is sent
      // leaves the list: after a failure, sending again takes up the rest.
      for (const [i, { id, file }] of (files ?? []).entries()) {
        setOpenId(id)
        if (files!.length > 1) setProgress([i + 1, files!.length])
        const type = checkMediaFile(file)!.category
        const uploaded = await uploadWhatsappMedia({ accountId, phoneNumberId, type, file })
        // Only the first answers the message being replied to.
        await onSend({ type, mediaId: uploaded.id, ...extras(type, id, file.name) }, i === 0)
        onRemove?.(id)
      }
      if (!files) {
        await onSend({ type, link: url!.href, ...extras(type, "link", url!.pathname.split("/").pop()) }, true)
        onClose()
      }
      // With files this closes with the last one, unless more were dropped on
      // it meanwhile: those are still to be looked at.
      setSending(false)
      setProgress(null)
    } catch (err) {
      // A refused upload or a refused send: both are worth reading.
      setError(getErrorMessage(err) || "Couldn't send it")
      setSending(false)
      setProgress(null)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !sending && onClose()}>
      <DialogContent
        className={files ? "flex max-w-lg flex-col gap-3 p-4 max-sm:h-[92svh]" : "max-w-lg"}
        // On a phone the keyboard would cover the picture.
        onOpenAutoFocus={files ? focusItself : undefined}
      >
        <DialogHeader className="shrink-0 pr-8 text-left">
          <DialogTitle className="truncate text-lg">{progress ? `Sending ${progress[0]} of ${progress[1]}` : several ? `Send ${files!.length} files` : files ? `Send ${TYPE_LABELS[type]}` : "Send a file from a link"}</DialogTitle>
          <DialogDescription className={files ? "sr-only" : undefined}>
            {files ? "Look it over, add a caption, then send." : "WhatsApp fetches it itself, so the link has to open for anyone, without signing in."}
          </DialogDescription>
        </DialogHeader>

        {file ? (
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-muted sm:min-h-64">
            {type === "image" || type === "sticker" ? (
              // eslint-disable-next-line @next/next/no-img-element
              preview && <img src={preview} alt="The photo to send" className="max-h-full max-w-full object-contain sm:max-h-[55svh]" />
            ) : type === "video" && preview ? (
              <video src={preview} controls playsInline aria-label="The video to send" className="max-h-full max-w-full sm:max-h-[55svh]" />
            ) : (
              <div className="min-w-0 space-y-2 p-6 text-center">
                {type === "audio" ? <Music className="mx-auto h-14 w-14 text-foreground-secondary" aria-hidden /> : <FileText className="mx-auto h-14 w-14 text-foreground-secondary" aria-hidden />}
                <p className="text-base font-medium [overflow-wrap:anywhere]">{file.name}</p>
                <p className="text-sm text-foreground-secondary">{formatBytes(file.size)}</p>
                {type === "audio" && preview && <audio src={preview} controls className="mx-auto max-w-full" />}
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="media-url">Link</Label>
              <Input id="media-url" type="url" inputMode="url" value={link} autoComplete="off" placeholder="https://example.com/menu.pdf" onChange={(e) => setLink(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="media-type">What it is</Label>
              <Select value={type} onValueChange={(value) => setLinkType(value as LinkType)}>
                <SelectTrigger id="media-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="image">Photo</SelectItem>
                  <SelectItem value="video">Video</SelectItem>
                  <SelectItem value="document">Document</SelectItem>
                  <SelectItem value="audio">Audio</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        {files && onAdd && (several || type === "image" || type === "video") && (
          <div className="flex shrink-0 gap-2 overflow-x-auto pb-1" role="group" aria-label="Files to send">
            {several && files.map((f) => (
              <Thumb key={f.id} file={f.file} current={f === picked} disabled={sending} onOpen={() => setOpenId(f.id)} onRemove={() => onRemove?.(f.id)} />
            ))}
            {preparing ? (
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-muted">
                <Loader2 className="h-5 w-5 animate-spin" aria-label="Getting them ready" />
              </span>
            ) : (
              !sending && files.length < MAX_FILES && (
                <label className="flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-muted text-foreground-secondary focus-within:ring-2 focus-within:ring-ring">
                  <Plus className="h-6 w-6" aria-hidden />
                  <input
                    type="file"
                    multiple
                    aria-label="Add more"
                    className="sr-only"
                    onChange={(e) => {
                      const more = [...(e.target.files ?? [])]
                      e.target.value = ""
                      if (more.length) onAdd(more)
                    }}
                  />
                </label>
              )
            )}
          </div>
        )}

        {(error || fileProblem) && (
          <p role="alert" className="shrink-0 text-sm text-destructive">
            {error || fileProblem}
          </p>
        )}
        <form
          className="flex shrink-0 items-center justify-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          {CAPTION_TYPES.includes(type) && (
            <Input aria-label="Caption" value={caption} maxLength={1024} autoComplete="off" placeholder="Add a caption…" className="h-12 flex-1 rounded-full bg-muted px-4" disabled={sending} onChange={(e) => setCaptions({ ...captions, [picked?.id ?? "link"]: e.target.value })} />
          )}
          <Button type="submit" size="icon" aria-label="Send" disabled={!ready || sending} className="h-12 w-12 shrink-0 rounded-full !bg-primary !bg-none">
            {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <SendHorizontal className="h-5 w-5" />}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
