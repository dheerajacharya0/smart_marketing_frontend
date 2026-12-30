"use client"

import dynamic from "next/dynamic"
import { useState, type ReactNode } from "react"
import { Loader2, Smile } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

/** Loaded when first opened: the names of every emoji are only needed then. */
export const EmojiGrid = dynamic(() => import("@/components/chat/emoji-grid"), {
  ssr: false,
  // As tall as what comes, so nothing jumps.
  loading: ({ error, retry }) => (
    <div className="flex h-[21.5rem] items-center justify-center">
      {error ? (
        <Button type="button" variant="outline" onClick={retry}>
          Couldn&apos;t load. Try again
        </Button>
      ) : (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading emoji" />
      )}
    </div>
  ),
})

interface EmojiPickerProps {
  onSelect: (emoji: string) => void
  disabled?: boolean
  /** Where the keyboard goes next, instead of back to the button. */
  onClosed?: () => void
  /** The sticker tray, given what closes this. */
  stickers: (close: () => void) => ReactNode
}

export function EmojiPicker({ onSelect, disabled, onClosed, stickers }: EmojiPickerProps) {
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          title="Emoji and stickers"
          aria-label="Insert emoji"
          disabled={disabled}
          className={cn("h-11 w-11 shrink-0 rounded-full", open && "bg-accent text-accent-foreground")}
        >
          <Smile className="h-5 w-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        collisionPadding={8}
        className="w-[22rem] max-w-[calc(100vw-1rem)] p-0"
        onCloseAutoFocus={(e) => {
          if (!onClosed) return
          e.preventDefault()
          onClosed()
        }}
      >
        {/* It stays open: picking two or three in a row is normal, and
            reopening it each time would be the annoying half of that. */}
        <Tabs defaultValue="emoji">
          <TabsList className="grid w-full grid-cols-2 rounded-b-none">
            <TabsTrigger value="emoji">Emoji</TabsTrigger>
            <TabsTrigger value="stickers">Stickers</TabsTrigger>
          </TabsList>
          <TabsContent value="emoji" className="mt-0">
            <EmojiGrid onPick={onSelect} />
          </TabsContent>
          <TabsContent value="stickers" className="mt-0">
            {stickers(() => setOpen(false))}
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  )
}
