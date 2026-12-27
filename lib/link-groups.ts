import type { TrackedLink } from "@/services/api"

/** One line of the links list: a link made by hand, or a whole campaign's links to one address. */
export interface LinkGroup {
  key: string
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
}

/** A campaign makes one link per person, so its links read as one line. Newest first, as they came. */
export function groupLinks(links: readonly TrackedLink[]): LinkGroup[] {
  const groups = new Map<string, LinkGroup>()
  for (const link of links) {
    const key = link.campaignId ? `${link.campaignId} ${link.destination}` : link.id
    const group = groups.get(key)
    if (!group) {
      groups.set(key, {
        key,
        campaignId: link.campaignId,
        destination: link.destination,
        url: link.campaignId ? null : link.url,
        links: 1,
        clicks: link.clickCount,
        opened: link.clickCount > 0 ? 1 : 0,
        lastClickedAt: link.lastClickedAt,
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
