"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Input } from "@/components/ui/input"
import { isTouchDevice } from "@/hooks/use-looking"
import { EMOJI_GROUPS, FLAG_CODES } from "@/lib/emoji-data"
import { addRecentEmoji, readRecentEmoji } from "@/lib/recent-emoji"
import { cn } from "@/lib/utils"

interface Emoji {
  char: string
  words: string
}
interface Group {
  name: string
  emoji: Emoji[]
}

const flagOf = (code: string) => String.fromCodePoint(...[...code].map((letter) => letter.charCodeAt(0) + 0x1f1a5))

function readGroups(): Group[] {
  const groups = EMOJI_GROUPS.map(([name, list]) => ({
    name,
    emoji: list.split(",").map((entry) => {
      const cut = entry.indexOf(" ")
      return { char: entry.slice(0, cut), words: entry.slice(cut + 1) }
    }),
  }))
  const names = new Intl.DisplayNames("en", { type: "region" })
  groups[groups.length - 1].emoji.push(...FLAG_CODES.split(" ").map((code) => ({ char: flagOf(code), words: `${names.of(code) ?? code} flag`.toLowerCase() })))
  return groups
}

/** Whole words first: "car" is a car before it is a card. */
export function findEmoji(groups: Group[], query: string): Emoji[] {
  const wanted = query.trim().toLowerCase().split(/\s+/)
  const rank = ({ words }: Emoji) => (wanted.every((w) => ` ${words} `.includes(` ${w} `)) ? 0 : 1)
  return groups
    .flatMap((group) => group.emoji)
    .filter(({ char, words }) => wanted.every((w) => ` ${words}`.includes(` ${w}`)) || char === query.trim())
    .sort((a, b) => rank(a) - rank(b))
}

/** Every emoji by group, those used lately first, with a search. */
export default function EmojiGrid({ onPick }: { onPick: (emoji: string) => void }) {
  const groups = useMemo(readGroups, [])
  // As it was on opening: the row must not move under a finger picking two.
  const [recent] = useState(readRecentEmoji)
  const [query, setQuery] = useState("")
  const list = useRef<HTMLDivElement>(null)
  const found = useMemo(() => (query.trim() ? findEmoji(groups, query) : null), [groups, query])
  // A new search starts at its best match.
  useEffect(() => void list.current?.scrollTo?.(0, 0), [query])

  const shown: Group[] = found
    ? [{ name: "", emoji: found }]
    : [...(recent.length ? [{ name: "Recent", emoji: recent.map((char) => ({ char, words: `${char} recent` })) }] : []), ...groups]

  return (
    <>
      <div className="border-b border-border-subtle p-2">
        <Input
          // On a phone it would throw the keyboard up over the emoji.
          autoFocus={!isTouchDevice()}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search emoji"
          placeholder="Search emoji"
          className="h-10"
          autoComplete="off"
        />
      </div>
      <div ref={list} className="relative h-64 overflow-y-auto overscroll-contain px-2 pb-2">
        {found?.length === 0 && <p className="px-1 py-8 text-center text-sm text-muted-foreground">No emoji for “{query.trim()}”.</p>}
        {shown.map((group) => (
          <section
            key={group.name}
            data-emoji-group={group.name}
            // Fourteen hundred buttons: only those in view are laid out.
            className="[contain-intrinsic-size:auto_60rem] [content-visibility:auto]"
          >
            {group.name && <h3 className="px-1 pb-1 pt-3 text-xs font-medium text-muted-foreground">{group.name}</h3>}
            <div className={cn("grid grid-cols-8", !group.name && "pt-2")}>
              {group.emoji.map(({ char, words }) => (
                <button
                  key={char}
                  type="button"
                  aria-label={words}
                  title={words}
                  onClick={() => {
                    addRecentEmoji(char)
                    onPick(char)
                  }}
                  className="focus-ring flex h-10 items-center justify-center rounded-md text-2xl leading-none hover:bg-accent"
                >
                  {char}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      {!found && (
        <nav aria-label="Emoji groups" className="flex justify-between border-t border-border-subtle px-1">
          {groups.map((group) => (
            <button
              key={group.name}
              type="button"
              aria-label={group.name}
              title={group.name}
              onClick={() => {
                const section = list.current?.querySelector<HTMLElement>(`[data-emoji-group="${group.name}"]`)
                // Not smooth: the groups between get their real height on the way.
                if (section) list.current?.scrollTo?.(0, section.offsetTop)
              }}
              className="focus-ring flex h-10 min-w-0 flex-1 items-center justify-center rounded-md text-lg leading-none grayscale hover:bg-accent hover:grayscale-0"
            >
              {group.emoji[0].char}
            </button>
          ))}
        </nav>
      )}
    </>
  )
}
