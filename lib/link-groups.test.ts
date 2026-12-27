import { describe, expect, it } from "vitest"
import type { TrackedLink } from "@/services/api"
import { groupLinks } from "./link-groups"

const link = (id: string, more: Partial<TrackedLink> = {}): TrackedLink => ({
  id, url: `https://x.test/${id}`, destination: "https://shop.test", campaignId: null, contactWaId: null, clickCount: 0,
  firstClickedAt: null, lastClickedAt: null, expiresAt: null, createdAt: "2026-01-01T00:00:00Z", ...more,
})

describe("groupLinks", () => {
  it("folds a campaign's links to one address into one line", () => {
    const [group, ...rest] = groupLinks([
      link("a", { campaignId: "c1", clickCount: 2, lastClickedAt: "2026-01-02T00:00:00Z" }),
      link("b", { campaignId: "c1", clickCount: 1, lastClickedAt: "2026-01-03T00:00:00Z" }),
      link("c", { campaignId: "c1" }),
    ])
    expect(rest).toEqual([])
    expect(group).toMatchObject({ links: 3, clicks: 3, opened: 2, url: null, lastClickedAt: "2026-01-03T00:00:00Z" })
  })

  it("keeps hand-made links, and a campaign's other addresses, apart", () => {
    const groups = groupLinks([link("a"), link("b"), link("c", { campaignId: "c1" }), link("d", { campaignId: "c1", destination: "https://other.test" })])
    expect(groups.map((g) => g.url)).toEqual(["https://x.test/a", "https://x.test/b", null, null])
  })
})
