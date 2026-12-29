"use client"

import { useRef } from "react"
import {
  Camera,
  FileText,
  Headphones,
  Images,
  IndianRupee,
  LayoutTemplate,
  Link2,
  List,
  MapPin,
  MousePointerClick,
  Paperclip,
  UserRound,
} from "lucide-react"

import type { InteractiveKind } from "@/components/chat/interactive-dialog"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { ALLOWED_MIME } from "@/lib/media-upload"

/** What each file window offers. Anything else is refused with the reason. */
const ACCEPT = {
  // Any photo: one WhatsApp doesn't take is turned into one it does.
  gallery: ["image/*", ...ALLOWED_MIME.video].join(","),
  document: [...ALLOWED_MIME.document, ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"].join(","),
  audio: ALLOWED_MIME.audio.join(","),
}

/**
 * Everything that can be sent besides plain text, behind the paperclip. A grid
 * over the message bar on a phone, a list on a computer. Files open the
 * device's own window at once, and are looked at before they are sent.
 */
export function ComposerMenu({
  onFiles,
  onLink,
  onCamera,
  onLocation,
  onContact,
  onInteractive,
  onTemplate,
  onPayment,
}: {
  onFiles: (files: File[]) => void
  /** A file that is already online. */
  onLink: () => void
  onCamera: () => void
  onLocation: () => void
  onContact: () => void
  onInteractive: (kind: InteractiveKind) => void
  onTemplate: () => void
  /** Left out until the account has connected its own Razorpay. */
  onPayment?: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const pick = (accept: string) => {
    if (!input.current) return
    input.current.accept = accept
    input.current.click()
  }
  const items = [
    { label: "Document", icon: FileText, run: () => pick(ACCEPT.document) },
    { label: "Camera", icon: Camera, run: onCamera },
    { label: "Gallery", icon: Images, run: () => pick(ACCEPT.gallery) },
    { label: "Audio", icon: Headphones, run: () => pick(ACCEPT.audio) },
    { label: "Location", icon: MapPin, run: onLocation },
    { label: "Contact", icon: UserRound, run: onContact },
    { label: "Template", icon: LayoutTemplate, run: onTemplate },
    { label: "Buttons", icon: MousePointerClick, run: () => onInteractive("buttons") },
    { label: "List", icon: List, run: () => onInteractive("list") },
    { label: "File link", icon: Link2, run: onLink },
    ...(onPayment ? [{ label: "Payment", icon: IndianRupee, run: onPayment }] : []),
  ]
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 rounded-full" aria-label="Add to your message">
            <Paperclip className="h-5 w-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          side="top"
          collisionPadding={8}
          className="max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto max-sm:grid max-sm:w-[calc(100vw-1rem)] max-sm:grid-cols-4 max-sm:gap-y-2 max-sm:rounded-2xl max-sm:p-4 sm:w-56"
        >
          {items.map((item) => (
            <DropdownMenuItem key={item.label} onSelect={item.run} className="min-h-11 gap-3 max-sm:flex-col max-sm:gap-1.5 max-sm:rounded-xl max-sm:px-0 max-sm:text-center max-sm:text-[13px]">
              <span className="flex items-center justify-center text-primary-emphasis max-sm:h-14 max-sm:w-14 max-sm:rounded-2xl max-sm:border max-sm:border-border-subtle">
                <item.icon className="h-5 w-5 max-sm:h-6 max-sm:w-6" aria-hidden />
              </span>
              {item.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Outside the menu, which is gone by the time a file is chosen. */}
      <input
        ref={input}
        type="file"
        multiple
        aria-label="File to send"
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ""
          if (files.length) onFiles(files)
        }}
      />
    </>
  )
}
