import { describe, expect, it } from "vitest"
import { groupErrors, toApiGroup } from "./segment-rules"
import { readNoReplyStarter } from "./segment-starters"

describe("readNoReplyStarter", () => {
  it("asks for people who read this campaign and didn't reply to it", () => {
    const { combinator, conditions } = readNoReplyStarter("g2")
    expect(groupErrors({ combinator, conditions })).toEqual([])
    expect(toApiGroup({ combinator, conditions })).toMatchObject({
      combinator: "and",
      conditions: [
        { type: "campaign", event: "read", operator: "within", days: 365, campaignId: "g2" },
        { type: "campaign", event: "replied", operator: "not_within", days: 365, campaignId: "g2" },
      ],
    })
  })
})
