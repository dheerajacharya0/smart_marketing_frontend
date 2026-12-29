"use client"

import { useEffect, useState } from "react"
import { ArrowLeft, ChevronDown, ChevronUp, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useMessageSearch } from "@/hooks/use-queries"
import type { MessageHit } from "@/services/api"

const SEARCH_AFTER_MS = 300

/** Finds words in this chat, in place of its header. Starts at the newest, up goes back in time. */
export function ChatSearch({
  accountId,
  phoneNumberId,
  conversationId,
  onShow,
  onClose,
}: {
  accountId: string
  phoneNumberId: string
  conversationId: string
  /** Brings the message on screen. */
  onShow: (hit: MessageHit) => void
  onClose: () => void
}) {
  const [text, setText] = useState("")
  const [asked, setAsked] = useState("")
  const [at, setAt] = useState(0)
  useEffect(() => {
    const id = setTimeout(() => setAsked(text.trim()), SEARCH_AFTER_MS)
    return () => clearTimeout(id)
  }, [text])
  const { data: hits, isFetching, isError } = useMessageSearch(accountId, phoneNumberId, asked, conversationId)

  // The newest one, as soon as they are found. Only for new words: a later
  // refresh of the same search must not move the reader.
  const [shownFor, setShownFor] = useState("")
  useEffect(() => {
    // Other words were typed: these ones count as new when they come back.
    if (shownFor && shownFor !== asked) setShownFor("")
    if (!hits || shownFor === asked) return
    setShownFor(asked)
    setAt(0)
    if (hits[0]) onShow(hits[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hits, asked, shownFor])

  const go = (to: number) => {
    const hit = hits?.[to]
    if (!hit) return
    setAt(to)
    onShow(hit)
  }
  const count = hits?.length ?? 0
  const searched = asked.length >= 2 && asked === text.trim()
  return (
    <form
      role="search"
      className="flex min-h-[3.75rem] items-center gap-1 border-b border-border-subtle bg-card px-2 sm:px-3"
      onSubmit={(e) => {
        e.preventDefault()
        go(at + 1)
      }}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Close search" onClick={onClose}>
        <ArrowLeft className="h-5 w-5" />
      </Button>
      <input
        type="search"
        autoFocus
        value={text}
        maxLength={100}
        autoComplete="off"
        placeholder="Search"
        aria-label="Search this chat"
        onChange={(e) => setText(e.target.value)}
        className="h-11 min-w-0 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
      />
      <span role="status" className="shrink-0 px-1 text-sm tabular-nums text-foreground-secondary">
        {!searched ? "" : isFetching && !hits ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Searching" /> : isError ? "Couldn't search" : count ? `${at + 1} of ${count}` : "Not found"}
      </span>
      <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Earlier match" disabled={at + 1 >= count} onClick={() => go(at + 1)}>
        <ChevronUp className="h-5 w-5" />
      </Button>
      <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Later match" disabled={at === 0 || !count} onClick={() => go(at - 1)}>
        <ChevronDown className="h-5 w-5" />
      </Button>
    </form>
  )
}
