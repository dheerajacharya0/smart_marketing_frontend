import { describe, expect, it } from "vitest"
import type { Campaign } from "@/services/api"
import { campaignSentence, featuredCampaign, sortCampaigns, streamPath, streamStages, streamThreads } from "./campaign-stage"

const c = (over: Partial<Campaign>) =>
  ({ id: "x", status: "completed", sentCount: 10, startedAt: null, completedAt: null, ...over }) as Campaign

describe("featuredCampaign", () => {
  it("prefers one that is sending over a newer finished one", () => {
    const rows = [
      c({ id: "done", completedAt: "2026-12-27T09:00:00Z" }),
      c({ id: "live", status: "running", startedAt: "2026-12-26T09:00:00Z" }),
    ]
    expect(featuredCampaign(rows)?.id).toBe("live")
  })

  it("falls back to the latest finished, skipping ones that sent nothing", () => {
    const rows = [
      c({ id: "old", completedAt: "2026-12-01T09:00:00Z" }),
      c({ id: "new", completedAt: "2026-12-20T09:00:00Z" }),
      c({ id: "empty", completedAt: "2026-12-26T09:00:00Z", sentCount: 0 }),
    ]
    expect(featuredCampaign(rows)?.id).toBe("new")
  })

  it("has nothing to show for drafts and scheduled sends", () => {
    expect(featuredCampaign([c({ status: "scheduled", sentCount: 0 })])).toBeNull()
  })
})

describe("streamStages", () => {
  it("gives each stage as a share of sent, never above 100", () => {
    const stages = streamStages({ sentCount: 200, deliveredCount: 210, readCount: 100, repliedCount: 5 })
    expect(stages.map((s) => s.share)).toEqual([100, 100, 50, 3])
  })

  it("leaves replies out when unknown, rather than showing zero", () => {
    expect(streamStages({ sentCount: 1, deliveredCount: 1, readCount: 1 }).map((s) => s.label)).toEqual([
      "Sent",
      "Delivered",
      "Read",
    ])
  })
})

describe("streamPath", () => {
  it("is as thick as the share at each end", () => {
    const d = streamPath([100, 50], 100, 40)
    expect(d.startsWith("M0,0")).toBe(true)
    expect(d).toContain("L100,10 L100,30")
    expect(d.endsWith("L0,40 Z")).toBe(true)
  })

  it("keeps a visible line for a tiny share, and none for zero", () => {
    expect(streamPath([100, 0.1], 100, 40)).toContain("L100,19 L100,21")
    expect(streamPath([100, 0], 100, 40)).toContain("L100,20 L100,20")
  })
})

describe("streamThreads", () => {
  const through = (shares: number[]) => streamThreads(shares, 50, 400, 100).filter((t) => !t.fall).length

  it("carries each step's share of threads to the end", () => {
    expect(through([100, 90, 60, 20])).toBe(10)
    const falls = streamThreads([100, 90, 60, 20], 50, 400, 100).map((t) => t.fall?.join)
    expect(falls.filter((j) => j === 0)).toHaveLength(5)
    expect(falls.filter((j) => j === 1)).toHaveLength(15)
    expect(falls.filter((j) => j === 2)).toHaveLength(20)
  })

  it("keeps one thread for a tiny share and none for zero", () => {
    expect(through([100, 0.1])).toBe(1)
    expect(through([100, 0])).toBe(0)
  })

  it("stays inside its box", () => {
    const ys = streamThreads([100, 50, 10], 50, 300, 100).flatMap((t) =>
      [...(t.path + " " + (t.fall?.path ?? "")).matchAll(/,(-?[\d.]+)/g)].map((m) => Number(m[1])),
    )
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...ys)).toBeLessThanOrEqual(100)
  })
})

describe("campaignSentence", () => {
  const base = { totalRecipients: 1200, sentCount: 410, deliveredCount: 396, readCount: 200, repliedCount: 9 }

  it("says what happened for each status", () => {
    expect(campaignSentence({ ...base, status: "running" })).toBe("410 of 1,200 sent so far.")
    expect(campaignSentence({ ...base, status: "paused" })).toBe("Stopped at 410 of 1,200.")
    expect(campaignSentence({ ...base, status: "completed" })).toBe("Reached 396 people. 9 replied.")
    expect(campaignSentence({ ...base, status: "scheduled", totalRecipients: 0 })).toBe(
      "Its audience is picked when it sends.",
    )
    expect(campaignSentence({ ...base, status: "cancelled", sentCount: 0 })).toBe("Cancelled before anything was sent.")
  })

  it("does not mention replies it has no count for", () => {
    expect(campaignSentence({ ...base, status: "completed", repliedCount: undefined })).toBe("Reached 396 people.")
  })
})

describe("sortCampaigns", () => {
  it("puts campaigns with no read rate last under read rate", () => {
    const rows = [
      c({ id: "none", sentCount: 0, readCount: 0 }),
      c({ id: "low", sentCount: 10, readCount: 1 }),
      c({ id: "high", sentCount: 10, readCount: 9 }),
    ]
    expect(sortCampaigns(rows, "read").map((r) => r.id)).toEqual(["high", "low", "none"])
  })
})
