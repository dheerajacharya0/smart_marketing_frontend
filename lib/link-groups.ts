import { readOptInLink } from "@/lib/opt-in-link"
import type { TrackedLink } from "@/services/api"

/** One line of the links list: a link made by hand, or a whole campaign's links to one address. */
export interface LinkGroup {
  key: string
  /** Its newest short link, which is its address in the app. */
  id: string
  campaignId: string | null
  destination: string
  /** The short link to copy. Null for a campaign: each person got their own. */
  url: string | null
  /** How many short links this line stands for. */
  links: number
  clicks: number
  /** Links opened at least once. */
  opened: number
  lastClickedAt: string | null
  createdAt: string
}

const keyOf = (link: TrackedLink) => (link.campaignId ? `${link.campaignId} ${link.destination}` : link.id)

/** The line a short link belongs to. Any of a campaign's links leads to the same one. */
export function groupOfLink(links: readonly TrackedLink[], linkId: string): LinkGroup | undefined {
  const link = links.find((l) => l.id === linkId)
  return link && groupLinks(links).find((g) => g.key === keyOf(link))
}

/** An address without the parts nobody reads. An opt-in link says what it does instead. */
export function readableDestination(destination: string): string {
  const optIn = readOptInLink(destination)
  if (optIn) return `Opens a chat with +${optIn.number}, ready to send "${optIn.text}"`
  return withoutScheme(destination).replace(/^www\./, "").replace(/\/$/, "")
}

export const withoutScheme = (url: string) => url.replace(/^https?:\/\//, "")

/** A campaign makes one link per person, so its links read as one line. Newest first, as they came. */
export function groupLinks(links: readonly TrackedLink[]): LinkGroup[] {
  const groups = new Map<string, LinkGroup>()
  for (const link of links) {
    const key = keyOf(link)
    const group = groups.get(key)
    if (!group) {
      groups.set(key, {
        key,
        id: link.id,
        campaignId: link.campaignId,
        destination: link.destination,
        url: link.campaignId ? null : link.url,
        links: 1,
        clicks: link.clickCount,
        opened: link.clickCount > 0 ? 1 : 0,
        lastClickedAt: link.lastClickedAt,
        createdAt: link.createdAt,
      })
      continue
    }
    group.links += 1
    group.clicks += link.clickCount
    if (link.clickCount > 0) group.opened += 1
    if (link.lastClickedAt && (!group.lastClickedAt || link.lastClickedAt > group.lastClickedAt)) group.lastClickedAt = link.lastClickedAt
  }
  return [...groups.values()]
}
