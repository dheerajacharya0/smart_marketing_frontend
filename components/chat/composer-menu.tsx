"use client"

import { FileText, Film, Image as ImageIcon, IndianRupee, LayoutTemplate, List, MousePointerClick, Music, Paperclip } from "lucide-react"

import type { AttachmentType } from "@/components/chat/attachment-dialog"
import type { InteractiveKind } from "@/components/chat/interactive-dialog"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

/** Everything that can be sent besides plain text, behind the paperclip. */
export function ComposerMenu({
  onAttach,
  onInteractive,
  onTemplate,
  onPayment,
}: {
  onAttach: (type: AttachmentType) => void
  onInteractive: (kind: InteractiveKind) => void
  onTemplate: () => void
  /** Left out until the account has connected its own Razorpay. */
  onPayment?: () => void
}) {
  const items = [
    { label: "Photo", icon: ImageIcon, run: () => onAttach("image") },
    { label: "Video", icon: Film, run: () => onAttach("video") },
    { label: "Document", icon: FileText, run: () => onAttach("document") },
    { label: "Audio", icon: Music, run: () => onAttach("audio") },
    { label: "Template", icon: LayoutTemplate, run: onTemplate },
    { label: "Reply buttons", icon: MousePointerClick, run: () => onInteractive("buttons") },
    { label: "List to choose from", icon: List, run: () => onInteractive("list") },
    ...(onPayment ? [{ label: "Request payment", icon: IndianRupee, run: onPayment }] : []),
  ]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 rounded-full" aria-label="Add to your message">
          <Paperclip className="h-5 w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="w-60">
        {items.map((item) => (
          <DropdownMenuItem key={item.label} onClick={item.run} className="min-h-11 gap-3">
            <item.icon className="h-5 w-5 text-foreground-secondary" /> {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
