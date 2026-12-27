"use client"

import Link from "next/link"
import {
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  PhoneCall,
  Send,
  Sparkles,
  Trash2,
  Video,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { extractTokens, isPositional, type TemplateComponent } from "@/lib/whatsapp-template"
import type { WhatsappTemplate } from "@/services/api"
import { cn } from "@/lib/utils"

export const TEMPLATE_STATUS_CLASS: Record<string, string> = {
  APPROVED: "bg-success-soft text-success border-success/25",
  PENDING: "bg-warning-soft text-warning border-warning/25",
  IN_APPEAL: "bg-warning-soft text-warning border-warning/25",
  REJECTED: "bg-destructive-soft text-foreground border-destructive/50",
  PAUSED: "bg-info-soft text-info border-info/25",
  DISABLED: "bg-muted text-muted-foreground border-border",
}

/** The body with its example values in place of {{1}} / {{name}}, as Meta will review it. */
export function bodyWithExamples(body: TemplateComponent | undefined): string {
  const text = body?.text ?? ""
  const tokens = extractTokens(text)
  const examples: Record<string, string> = {}
  if (isPositional(tokens)) {
    const values = body?.example?.body_text?.[0] ?? []
    ;[...tokens].sort((a, b) => Number(a) - Number(b)).forEach((t, i) => (examples[t] = values[i] ?? ""))
  } else {
    for (const p of body?.example?.body_text_named_params ?? []) examples[p.param_name] = p.example
  }
  return text.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (match, token) => examples[token] || match)
}

const MEDIA_ICON = { IMAGE: ImageIcon, VIDEO: Video, DOCUMENT: FileText } as const

/**
 * Meta's rejection reason. The templates list gives our stored copy as
 * `rejectedReason`; Meta's own field is `rejected_reason`. "NONE" is no reason.
 */
export function rejectionReason(template: WhatsappTemplate): string | null {
  for (const value of [template.rejectedReason, template.rejected_reason]) {
    if (typeof value === "string" && value.trim() && value.toUpperCase() !== "NONE") return value
  }
  return null
}

/**
 * One template as it will arrive: a WhatsApp bubble with its header, body
 * (examples filled in), footer and buttons, with its name and review status
 * under it. It sits on the gallery's chat ground, so it draws no box itself.
 */
export function TemplateCard({
  template,
  editable,
  deleting,
  onEdit,
  onDelete,
  onFix,
  index = 0,
}: {
  template: WhatsappTemplate
  editable: boolean
  deleting: boolean
  onEdit: () => void
  onDelete: () => void
  /** Offered on a rejected template: the AI suggests what to change. */
  onFix?: () => void
  index?: number
}) {
  const components = template.components ?? []
  const header = components.find((c) => c.type === "HEADER")
  const body = components.find((c) => c.type === "BODY")
  const footer = components.find((c) => c.type === "FOOTER")
  const buttons = components.find((c) => c.type === "BUTTONS")?.buttons ?? []
  const MediaIcon = header?.format ? MEDIA_ICON[header.format as keyof typeof MEDIA_ICON] : undefined
  const status = template.status ?? ""
  // Only a rejected template has a cause to show: a paused or pending one
  // can still carry an old reason.
  const rejection = status === "REJECTED" ? rejectionReason(template) : null
  const canFix = status === "REJECTED" && Boolean(onFix)

  return (
    <article
      style={{ "--signal-index": Math.min(index, 7) } as React.CSSProperties}
      className="signal-rise break-inside-avoid pb-9"
    >
      <div className={cn("chat-bubble chat-bubble-out chat-bubble-tail !max-w-full space-y-1 !p-3", status === "DISABLED" && "opacity-60")}>
        {MediaIcon ? (
          <div className="mb-2 flex h-32 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <MediaIcon aria-hidden className="h-8 w-8" />
          </div>
        ) : header?.text ? (
          <p className="font-semibold">{header.text.replace(/\{\{\s*1\s*\}\}/, header.example?.header_text?.[0] || "{{1}}")}</p>
        ) : null}
        <p className="line-clamp-[12] whitespace-pre-wrap break-words text-sm">
          {bodyWithExamples(body) || <span className="italic text-muted-foreground">No body text</span>}
        </p>
        {footer?.text && <p className="text-xs text-foreground-secondary">{footer.text}</p>}
      </div>
      {buttons.length > 0 && (
        <div className="mt-1 space-y-1">
          {buttons.slice(0, 3).map((b, i) => (
            <div key={i} className="flex items-center justify-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm font-medium text-primary-emphasis shadow-xs">
              {b.type === "URL" ? (
                <ExternalLink aria-hidden className="h-4 w-4 shrink-0" />
              ) : b.type === "PHONE_NUMBER" ? (
                <PhoneCall aria-hidden className="h-4 w-4 shrink-0" />
              ) : (
                <MessageCircle aria-hidden className="h-4 w-4 shrink-0" />
              )}
              <span className="truncate">{b.text}</span>
            </div>
          ))}
        </div>
      )}

      <div className="mt-2 space-y-2 px-1">
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 break-words pt-2.5 font-mono text-sm font-medium tracking-normal">{template.name}</h2>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0 rounded-full"
                aria-label={`Actions for ${template.name}`}
                disabled={deleting}
              >
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              // Radix returns focus to the trigger on close by default, which then
              // drags the browser's native focus-into-view scroll back down to this
              // card — fighting the editor's own scroll-to-top when Edit is chosen.
              // Editor opens above the gallery, so hand focus off to the editor's
              // onEdit/onDelete handlers decide where it goes next.
              onCloseAutoFocus={(e) => e.preventDefault()}
            >
              {status === "APPROVED" && (
                <DropdownMenuItem asChild>
                  <Link href="/dashboard/campaigns?new=1">
                    <Send className="mr-2 h-4 w-4" />
                    Use in a campaign
                  </Link>
                </DropdownMenuItem>
              )}
              {canFix && (
                <DropdownMenuItem onSelect={onFix}>
                  <Sparkles className="mr-2 h-4 w-4" />
                  Fix with AI
                </DropdownMenuItem>
              )}
              {editable && (
                <DropdownMenuItem onSelect={onEdit}>
                  <Pencil className="mr-2 h-4 w-4" />
                  Edit
                </DropdownMenuItem>
              )}
              {(status === "APPROVED" || editable) && <DropdownMenuSeparator />}
              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={onDelete}>
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="!mt-0 flex flex-wrap items-center gap-2 text-sm text-foreground-secondary">
          {status && (
            <Badge variant="outline" className={cn("capitalize", TEMPLATE_STATUS_CLASS[status])}>
              {status.toLowerCase().replace(/_/g, " ")}
            </Badge>
          )}
          {template.category && <span>{template.category.toLowerCase()}</span>}
          {template.language && <span className="font-mono text-xs">{template.language}</span>}
        </div>
        {rejection && (
          <p className="text-sm font-medium">
            Rejected: {rejection.toLowerCase().replace(/_/g, " ")}
          </p>
        )}
        {canFix && (
          <Button variant="outline" className="h-11 w-full" onClick={onFix}>
            <Sparkles className="mr-2 h-4 w-4" />
            Fix with AI
          </Button>
        )}
      </div>
    </article>
  )
}
