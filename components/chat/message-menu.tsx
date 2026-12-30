"use client"

import { useRef, useState, type ReactNode } from "react"
import { Copy, Forward, Info, Plus, Reply, Star, StarOff } from "lucide-react"
import toast from "react-hot-toast"

import { EmojiGrid } from "@/components/chat/emoji-picker"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { ConversationMessage } from "@/hooks/use-chat-messages"
import { isTouchDevice } from "@/hooks/use-looking"
import { useSwipeToReply } from "@/hooks/use-swipe-to-reply"
import { focusItself } from "@/lib/focus-itself"
import { canForward, canReact, canReply, canStar, copyTextOf, hasInfo, QUICK_EMOJI } from "@/lib/message-actions"
import { cn } from "@/lib/utils"

/**
 * What you can do with a message: press and hold it on a phone, right-click it
 * or use its arrow on a computer, or swipe it right to reply. One menu for the
 * whole thread, so a long chat doesn't carry one per message.
 */
export function MessageMenu({
  find,
  textOf,
  canWrite,
  onReply,
  onReact,
  onForward,
  onStar,
  onInfo,
  children,
}: {
  find: (id: string) => ConversationMessage | undefined
  /** The message as it reads on screen, template filled in. */
  textOf: (message: ConversationMessage) => string
  /** Within the 24 hours: WhatsApp takes a reply or a reaction. */
  canWrite: boolean
  onReply: (message: ConversationMessage) => void
  onReact: (message: ConversationMessage, emoji: string) => void
  onForward: (message: ConversationMessage) => void
  onStar: (message: ConversationMessage) => void
  onInfo: (message: ConversationMessage) => void
  children: ReactNode
}) {
  const [id, setId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [reactingTo, setReactingTo] = useState<ConversationMessage | null>(null)
  /** Runs once the menu is gone and no longer holds the focus. */
  const next = useRef<(() => void) | null>(null)
  const message = id ? find(id) : undefined
  const reactTarget = reactingTo && find(reactingTo.id)

  const swipe = useSwipeToReply((swiped) => {
    const target = find(swiped)
    if (target && canWrite && canReply(target)) onReply(target)
  })

  const pick = (e: React.SyntheticEvent) => {
    const row = (e.target as Element).closest<HTMLElement>("[data-message-id]")
    if (row?.dataset.messageId) setId(row.dataset.messageId)
    // Between messages there is nothing to act on.
    else e.preventDefault()
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success("Copied")
    } catch {
      toast.error("Your browser didn't allow copying")
    }
  }

  const mine = message?.reactions?.find((r) => r.sender === "me")?.emoji
  const text = message ? copyTextOf(message, textOf(message)) : ""
  const items: [typeof Reply, string, () => void][] = message
    ? [
        ...(canWrite && canReply(message) ? [[Reply, "Reply", () => onReply(message)] as [typeof Reply, string, () => void]] : []),
        ...(canForward(message) ? [[Forward, "Forward", () => onForward(message)] as [typeof Reply, string, () => void]] : []),
        ...(text ? [[Copy, "Copy", () => void copy(text)] as [typeof Reply, string, () => void]] : []),
        ...(canStar(message)
          ? [[message.starred ? StarOff : Star, message.starred ? "Unstar" : "Star", () => onStar(message)] as [typeof Reply, string, () => void]]
          : []),
        ...(hasInfo(message) ? [[Info, "Message info", () => onInfo(message)] as [typeof Reply, string, () => void]] : []),
      ]
    : []

  return (
    <>
      <ContextMenu
        onOpenChange={(now) => {
          setOpen(now)
          if (now) navigator.vibrate?.(8)
        }}
      >
        <ContextMenuTrigger asChild>
          <div
            {...swipe}
            onContextMenuCapture={(e) => {
              // A real right-click on a link or on selected text wants the browser's own menu.
              const byMouse = e.nativeEvent.isTrusted && (e.nativeEvent as PointerEvent).pointerType !== "touch"
              const selected = window.getSelection()
              const onSelection = !!selected?.toString() && selected.containsNode(e.target as Node, true)
              if (byMouse && (onSelection || (e.target as Element).closest("a"))) e.stopPropagation()
            }}
            onContextMenu={pick}
            onPointerDown={(e) => {
              swipe.onPointerDown(e)
              pick(e)
            }}
            onClickCapture={(e) => {
              swipe.onClickCapture(e)
              // Lifting the finger that opened the menu is not a tap on the message.
              if (!open) return
              e.preventDefault()
              e.stopPropagation()
            }}
            className="chat-messages"
          >
            {children}
          </div>
        </ContextMenuTrigger>
        {message && items.length > 0 && (
          <ContextMenuContent
            className="w-64"
            onCloseAutoFocus={(e) => {
              if (!next.current) return
              e.preventDefault()
              next.current()
              next.current = null
            }}
          >
            {canWrite && canReact(message, Date.now()) && (
              <div className="flex justify-between border-b border-border-subtle pb-1">
                {QUICK_EMOJI.map((emoji) => (
                  <ContextMenuItem
                    key={emoji}
                    aria-label={mine === emoji ? `Take back ${emoji}` : `React ${emoji}`}
                    onSelect={() => onReact(message, mine === emoji ? "" : emoji)}
                    className={cn("h-10 w-8 justify-center rounded-full p-0 text-xl sm:h-8", mine === emoji && "bg-primary-soft")}
                  >
                    {emoji}
                  </ContextMenuItem>
                ))}
                <ContextMenuItem
                  aria-label="More emoji"
                  onSelect={() => (next.current = () => setReactingTo(message))}
                  className="h-10 w-8 justify-center rounded-full p-0 sm:h-8"
                >
                  <Plus className="h-5 w-5 text-muted-foreground" />
                </ContextMenuItem>
              </div>
            )}
            {items.map(([Icon, label, run]) => (
              <ContextMenuItem
                key={label}
                // Copying must happen inside the click, or the browser refuses it.
                onSelect={() => (label === "Copy" ? run() : (next.current = run))}
                className="min-h-11 gap-3 sm:min-h-9"
              >
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden /> {label}
              </ContextMenuItem>
            ))}
          </ContextMenuContent>
        )}
      </ContextMenu>

      <Dialog open={!!reactTarget && !reactTarget.deleted} onOpenChange={(now) => !now && setReactingTo(null)}>
        {/* On a phone the search would bring the keyboard up over the emoji. */}
        <DialogContent className="max-w-sm" onOpenAutoFocus={isTouchDevice() ? focusItself : undefined}>
          <DialogHeader>
            <DialogTitle>React</DialogTitle>
            <DialogDescription>The customer sees it on their message.</DialogDescription>
          </DialogHeader>
          <EmojiGrid
            onPick={(emoji) => {
              if (reactingTo) onReact(reactingTo, emoji)
              setReactingTo(null)
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
