"use client"

import { useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { cn } from "@/lib/utils"
import { getLinkPreview } from "@/services/api"

/** A smaller picture is a logo: next to the words, not across the bubble. */
const WIDE_PX = 300

/** Its size is known once it is read, which for bytes already here is at once. */
function usePicture(src: string | null | undefined) {
  const [picture, setPicture] = useState<{ src: string; wide: boolean } | null>(null)
  useEffect(() => {
    if (!src) return
    let here = true
    const image = new Image()
    image.onload = () => here && setPicture({ src, wide: image.naturalWidth >= WIDE_PX && image.naturalWidth >= image.naturalHeight })
    image.src = src
    return () => {
      here = false
    }
  }, [src])
  return picture
}

/** The page behind a message's first link, as WhatsApp shows it. Nothing when it has no title, or can't be read. */
export function LinkCard({ accountId, conversationId, messageId, href }: { accountId: string; conversationId: string; messageId: string; href: string }) {
  const place = useRef<HTMLSpanElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = place.current
    if (!el || seen) return
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setSeen(true), { rootMargin: "200px" })
    observer.observe(el)
    return () => observer.disconnect()
  }, [seen])

  const { data } = useQuery({
    // An edited message has another link.
    queryKey: ["link-preview", accountId, messageId, href],
    queryFn: ({ signal }) => getLinkPreview(conversationId, messageId, accountId, signal),
    enabled: seen,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const picture = usePicture(data?.image)

  if (!data) return <span ref={place} aria-hidden className="block" />
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className={cn("focus-ring mb-1.5 mt-0.5 flex w-72 max-w-full overflow-hidden rounded-md bg-foreground/5 hover:bg-foreground/10", picture?.wide && "flex-col")}
    >
      {picture && <img src={picture.src} alt="" className={cn("shrink-0 object-cover", picture.wide ? "h-36 w-full" : "h-20 w-20")} />}
      <span className="min-w-0 flex-1 px-2.5 py-2">
        <span className="line-clamp-2 break-words text-sm font-medium leading-snug" dir="auto">{data.title}</span>
        {data.description && <span className="mt-0.5 line-clamp-2 break-words text-xs leading-snug text-foreground-secondary" dir="auto">{data.description}</span>}
        <span className="mt-1 block truncate text-xs text-foreground-secondary">{data.site}</span>
      </span>
    </a>
  )
}
