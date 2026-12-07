import { describe, expect, it } from "vitest"
import {
  failurePauseText,
  isFailurePaused,
  resendConfirmText,
  resendLabel,
  waitingNote,
} from "@/lib/campaign-failures"
import type { CampaignFailureGroup } from "@/services/api"

const group = (over: Partial<CampaignFailureGroup> = {}): CampaignFailureGroup => ({
  code: 131042,
  category: "billing",
  label: "Meta billing problem",
  hint: "Add a payment method.",
  fixUrl: "https://business.facebook.com/billing_hub/",
  count: 100,
  resendable: true,
  readyCount: 100,
  readyAt: null,
  ...over,
})

describe("resendLabel", () => {
  it("says resend for problems the customer fixes", () => {
    expect(resendLabel(group())).toBe("Resend to 100 people")
    expect(resendLabel(group({ category: "account", readyCount: 1, count: 1 }))).toBe("Resend to 1 person")
  })

  it("says retry for problems that clear with time", () => {
    expect(resendLabel(group({ code: 131049, category: "marketing_limit", readyCount: 4 }))).toBe(
      "Retry 4 people"
    )
  })

  it("offers nothing that would fail again, or nothing ready yet", () => {
    expect(resendLabel(group({ code: 131026, category: "recipient", resendable: false, readyCount: 0 }))).toBeNull()
    expect(resendLabel(group({ code: 131049, category: "marketing_limit", readyCount: 0 }))).toBeNull()
  })
})

describe("waitingNote", () => {
  it("says when the waiting ones can go", () => {
    const g = group({
      code: 131049,
      category: "marketing_limit",
      count: 10,
      readyCount: 0,
      readyAt: "2026-12-08T10:00:00.000Z",
    })
    expect(waitingNote(g)).toMatch(/^Can be retried from .+, 24 hours after Meta refused\.$/)
    expect(waitingNote({ ...g, readyCount: 4 })).toMatch(/^6 more can be retried from /)
  })

  it("is silent when nothing waits", () => {
    expect(waitingNote(group())).toBeNull()
    expect(waitingNote(group({ resendable: false, readyAt: "2026-12-08T10:00:00.000Z" }))).toBeNull()
    expect(waitingNote(group({ readyAt: "not a date", readyCount: 0 }))).toBeNull()
  })
})

describe("resendConfirmText", () => {
  it("warns to fix billing first", () => {
    expect(resendConfirmText(group())).toMatch(/these 100 people again/)
    expect(resendConfirmText(group())).toMatch(/Fix the problem in Meta first/)
  })

  it("has no fix-first line for a time-based problem", () => {
    const text = resendConfirmText(group({ category: "rate_limit", readyCount: 1 }))
    expect(text).toMatch(/this person again/)
    expect(text).not.toMatch(/Fix the problem/)
  })
})

describe("failure-rate pause", () => {
  it("is only the automatic pause", () => {
    expect(isFailurePaused({ status: "paused", pauseReason: "high_failure_rate" })).toBe(true)
    expect(isFailurePaused({ status: "paused", pauseReason: null })).toBe(false)
    // Resumed: the reason is cleared, but guard the status too.
    expect(isFailurePaused({ status: "running", pauseReason: "high_failure_rate" })).toBe(false)
  })

  it("explains it with the numbers", () => {
    expect(failurePauseText({ failedCount: 30, deliveredCount: 10 })).toMatch(
      /^30 of 40 messages with a result so far failed \(75%\)\./
    )
    expect(failurePauseText({ failedCount: 0, deliveredCount: 0 })).toMatch(/\(0%\)/)
  })
})
