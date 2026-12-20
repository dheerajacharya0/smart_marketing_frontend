"use client"

import { useRef, useState, type FormEvent } from "react"
import { FileText, Globe, Loader2, RefreshCw, Trash2, Upload } from "lucide-react"
import { toast } from "react-hot-toast"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { toastActionError } from "@/lib/plan-limit-toast"
import {
  KNOWLEDGE_DEFAULTS,
  MAX_PDF_BYTES,
  PDF_COMPRESS_ABOVE_BYTES,
  describeSource,
  displayAddress,
} from "@/lib/ai-auto-reply"
import {
  addAiKnowledgePdf,
  addAiKnowledgeWebsite,
  refreshAiKnowledgeSource,
  removeAiKnowledgeSource,
  setAiKnowledgeSourceSendable,
  type AiAutoReplySettings,
  type AiKnowledgeSource,
} from "@/services/api"

interface Props {
  accountId: string
  phoneNumberId: string
  settings: AiAutoReplySettings
  /** The settings the server answered with, sources included. */
  onChange: (settings: AiAutoReplySettings) => void
}

/** What is running: adding a website or PDF, or refreshing/removing/switching one source. */
type Busy =
  | { kind: "website" }
  /** `big`: its photos are being shrunk on the server, which takes a while. */
  | { kind: "pdf"; big: boolean }
  | { kind: "refresh" | "remove" | "send"; id: string }
  | null

/**
 * Websites and PDFs the AI auto-reply answers from, besides the business info.
 * Each change is saved at once (it's read on the server), unlike the form
 * above it, which waits for Save.
 */
export function AiKnowledgeSources({ accountId, phoneNumberId, settings, onChange }: Props) {
  const sources = settings.sources ?? []
  const maxSources = settings.maxSources ?? KNOWLEDGE_DEFAULTS.maxSources
  const maxChars = settings.maxKnowledgeChars ?? KNOWLEDGE_DEFAULTS.maxKnowledgeChars
  const maxSourceChars = settings.maxSourceChars ?? KNOWLEDGE_DEFAULTS.maxSourceChars
  const usedChars = settings.knowledgeChars ?? 0
  const full = sources.length >= maxSources
  // Starter: what's there can still be removed, nothing added or read again.
  const canAdd = settings.planAllows

  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState<Busy>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const run = async (next: NonNullable<Busy>, action: () => Promise<AiAutoReplySettings>, done: string, failed: string) => {
    setBusy(next)
    try {
      onChange(await action())
      toast.success(done)
      return true
    } catch (err) {
      toastActionError(err, failed)
      return false
    } finally {
      setBusy(null)
    }
  }

  const addWebsite = async (e: FormEvent) => {
    e.preventDefault()
    if (!url.trim() || busy) return
    const ok = await run(
      { kind: "website" },
      () => addAiKnowledgeWebsite(phoneNumberId, accountId, url.trim()),
      "Website added",
      "Couldn't read that website",
    )
    if (ok) setUrl("")
  }

  const addPdf = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = ""
    if (!file || busy) return
    if (file.size > MAX_PDF_BYTES) {
      toast.error("PDFs can be up to 50 MB")
      return
    }
    await run(
      { kind: "pdf", big: file.size > PDF_COMPRESS_ABOVE_BYTES },
      () => addAiKnowledgePdf(phoneNumberId, accountId, file),
      "PDF added",
      "Couldn't read that PDF",
    )
  }

  const refresh = (source: AiKnowledgeSource) =>
    run(
      { kind: "refresh", id: source.id },
      () => refreshAiKnowledgeSource(phoneNumberId, accountId, source.id),
      "Website read again",
      "Couldn't read the website again",
    )

  const remove = (source: AiKnowledgeSource) =>
    run(
      { kind: "remove", id: source.id },
      () => removeAiKnowledgeSource(phoneNumberId, accountId, source.id),
      "Removed",
      "Couldn't remove it",
    )

  const setSendable = (source: AiKnowledgeSource, sendable: boolean) =>
    run(
      { kind: "send", id: source.id },
      () => setAiKnowledgeSourceSendable(phoneNumberId, accountId, source.id, sendable),
      sendable ? "The AI can send this PDF" : "The AI won't send this PDF",
      "Couldn't change that",
    )

  const anyTruncated = sources.some((s) => s.truncated)
  /** Removing this one leaves the AI nothing to answer from, so it turns off. */
  const turnsOff = settings.enabled && !settings.businessInfo.trim() && sources.length === 1

  return (
    <div className="space-y-2">
      <Label htmlFor={`ai-website-${phoneNumberId}`}>Websites and PDFs</Label>
      <p className="text-xs text-muted-foreground">
        The AI also answers from these: your website (up to 10 pages of it) or PDFs such as a price list, menu or
        brochure. Anything here counts as business info, so keep it up to date. Photos on your website that have a
        description can be sent by the AI when a customer asks to see something; refresh a website to load them. A PDF
        such as a rate card or brochure can be sent too, if you switch that on for it.
      </p>

      {sources.length > 0 && (
        <ul className="divide-y rounded-md border">
          {sources.map((source) => {
            const Icon = source.kind === "website" ? Globe : FileText
            const working = busy && "id" in busy && busy.id === source.id
            const label = source.kind === "website" ? displayAddress(source.name) : source.name
            return (
              <li key={source.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium" title={source.name}>
                    {source.kind === "website" ? displayAddress(source.name) : source.name}
                  </p>
                  <p className="text-xs text-muted-foreground">{describeSource(source)}</p>
                  {source.kind === "pdf" && source.canSend === true && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <Switch
                        id={`ai-send-${source.id}`}
                        checked={Boolean(source.sendable)}
                        // Off is always allowed; on needs a plan with the AI.
                        disabled={Boolean(busy) || (!canAdd && !source.sendable)}
                        onCheckedChange={(on) => void setSendable(source, on)}
                      />
                      <Label htmlFor={`ai-send-${source.id}`} className="text-xs font-normal">
                        The AI may send this file to customers
                      </Label>
                      {working && busy?.kind === "send" && (
                        <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" aria-hidden />
                      )}
                    </div>
                  )}
                  {source.kind === "pdf" && source.canSend === false && canAdd && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Added before PDFs could be sent. Remove it and upload it again to let the AI send it.
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {source.kind === "website" && canAdd && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={Boolean(busy)}
                      onClick={() => void refresh(source)}
                      aria-label={`Read ${displayAddress(source.name)} again`}
                    >
                      {working && busy?.kind === "refresh" ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <RefreshCw className="h-4 w-4" />
                      )}
                      <span className="ml-1.5 hidden sm:inline">Refresh</span>
                    </Button>
                  )}
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={Boolean(busy)}
                        aria-label={`Remove ${label}`}
                      >
                        {working && busy?.kind === "remove" ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle className="break-words">Remove {label}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          The AI stops answering from it.{" "}
                          {source.kind === "website"
                            ? "You can add the website again later."
                            : "To use it again, you'll need to upload the PDF again."}
                          {turnsOff && " AI auto-reply also turns off: it has nothing else to answer from."}
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Keep it</AlertDialogCancel>
                        <AlertDialogAction onClick={() => void remove(source)}>Remove</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {!canAdd ? (
        <p className="text-xs text-muted-foreground">
          Upgrade to Growth or Pro to add websites and PDFs.
        </p>
      ) : full ? (
        <p className="text-xs text-muted-foreground">
          You&apos;ve added {maxSources} websites and PDFs, the most there can be. Remove one to add another.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={(e) => void addWebsite(e)} className="flex min-w-0 flex-1 basis-64 gap-2">
            <Input
              id={`ai-website-${phoneNumberId}`}
              type="text"
              inputMode="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="yourshop.com"
              disabled={Boolean(busy)}
              className="min-w-0"
            />
            <Button type="submit" variant="outline" disabled={!url.trim() || Boolean(busy)}>
              {busy?.kind === "website" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {busy?.kind === "website" ? "Reading…" : "Add website"}
            </Button>
          </form>
          <input
            ref={fileInput}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            aria-label="PDF to upload"
            onChange={(e) => void addPdf(e.target.files?.[0])}
          />
          <Button variant="outline" disabled={Boolean(busy)} onClick={() => fileInput.current?.click()}>
            {busy?.kind === "pdf" ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Upload className="mr-2 h-4 w-4" />
            )}
            {busy?.kind === "pdf" ? "Reading…" : "Upload PDF"}
          </Button>
        </div>
      )}

      {busy?.kind === "pdf" && busy.big && (
        <p className="text-xs text-muted-foreground" role="status">
          Shrinking the photos in this PDF so it&apos;s quick to open on WhatsApp. This can take a minute.
        </p>
      )}

      <p className={`text-xs ${anyTruncated ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>
        {anyTruncated
          ? `Some text was left out: the AI reads up to ${maxSourceChars.toLocaleString("en-IN")} characters of each website or PDF, ${maxChars.toLocaleString("en-IN")} in all. Put what customers ask about most in the business info, or upload a shorter PDF with just that.`
          : `${usedChars.toLocaleString("en-IN")} / ${maxChars.toLocaleString("en-IN")} characters · ${sources.length} of ${maxSources}`}
      </p>
    </div>
  )
}
