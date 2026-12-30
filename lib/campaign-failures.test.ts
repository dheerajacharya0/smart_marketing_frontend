import { describe, expect, it } from "vitest"
import { formatDateTime } from "@/lib/format-date"
import {
  autoRetryNote,
  failurePauseText,
  isFailurePaused,
  receivedNote,
  repeatWarning,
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

describe("people another campaign has reached since", () => {
  const capped = group({ code: 131049, category: "marketing_limit", count: 10, readyCount: 6, receivedCount: 4 })

  it("says so, and leaves them out of every other line", () => {
    expect(receivedNote(group())).toBeNull()
    expect(receivedNote(capped)).toMatch(/^4 people got this template/)
    expect(resendLabel(capped)).toBe("Retry 6 people")
    expect(waitingNote({ ...capped, readyAt: "2026-12-31T10:00:00Z" })).toBeNull()
    expect(autoRetryNote(capped, true)).toContain("6 people")
    expect(autoRetryNote({ ...capped, count: 4, readyCount: 0 }, true)).toBeNull()
  })
})

describe("repeat failures", () => {
  const capped = group({ code: 131049, category: "marketing_limit", count: 18, readyCount: 18 })

  it("is quiet when nobody was retried before, or the backend doesn't say", () => {
    expect(repeatWarning(capped)).toBeNull()
    expect(repeatWarning({ ...capped, repeatCount: 0 })).toBeNull()
    expect(resendLabel(capped)).toBe("Retry 18 people")
  })

  it("warns that Meta refused the marketing limit again, and says anyway", () => {
    const g = { ...capped, repeatCount: 10 }
    expect(repeatWarning(g)).toMatch(/^10 of these were already retried and Meta refused again\./)
    expect(repeatWarning(g)).toMatch(/message they start/)
    expect(resendLabel(g)).toBe("Retry 18 people anyway")
    expect(resendConfirmText(g)).toMatch(/Meta refused again/)
  })

  it("says anyway only when the people this would send include repeats", () => {
    // 4 repeats still inside Meta's 24h; the 6 ready now are all first-timers.
    const waiting = { ...capped, count: 10, readyCount: 6, repeatCount: 4, readyRepeatCount: 0 }
    expect(resendLabel(waiting)).toBe("Retry 6 people")
    expect(resendConfirmText(waiting)).not.toMatch(/already retried/)
    // The card still tells about the repeats.
    expect(repeatWarning(waiting)).toMatch(/^4 of these were already retried/)

    const someReady = { ...waiting, readyRepeatCount: 2 }
    expect(resendLabel(someReady)).toBe("Retry 6 people anyway")
    expect(resendConfirmText(someReady)).toMatch(/2 of these were already retried/)
    expect(resendConfirmText({ ...someReady, readyRepeatCount: 6 })).toMatch(/All 6 were already retried/)
  })

  it("words a whole group and a single person", () => {
    expect(repeatWarning({ ...capped, repeatCount: 18 })).toMatch(/^All 18 were already retried/)
    expect(repeatWarning({ ...capped, count: 1, readyCount: 1, repeatCount: 1 })).toMatch(
      /^This person was already retried/
    )
  })

  it("has a plain warning for other codes, and none for what can't be resent", () => {
    const g = group({ category: "rate_limit", code: 130429, repeatCount: 2 })
    expect(repeatWarning(g)).toMatch(/failed the same way again/)
    expect(repeatWarning(group({ resendable: false, repeatCount: 5 }))).toBeNull()
    // Billing keeps its fix-first wording; the warning still shows.
    expect(resendLabel(group({ repeatCount: 3 }))).toBe("Resend to 100 people")
  })
})

describe("autoRetryNote", () => {
  const capped = group({
    code: 131049,
    category: "marketing_limit",
    count: 10,
    readyCount: 0,
    readyAt: "2026-12-22T07:14:00.000Z",
    autoRetryAt: "2026-12-22T07:14:00.000Z",
  })
  const dec21 = Date.parse("2026-12-21T12:00:00.000Z")

  it("says when the never-resent ones go by themselves", () => {
    expect(autoRetryNote(capped, true, dec21)).toMatch(
      /^Automatic retry is on: 10 people will be sent again from .+, 24 hours/
    )
    expect(autoRetryNote({ ...capped, repeatCount: 9 }, true, dec21)).toMatch(/: 1 person will be sent again/)
  })

  it("says shortly once the time has passed, or with no time from the backend", () => {
    const after = Date.parse("2026-12-22T08:00:00.000Z")
    expect(autoRetryNote(capped, true, after)).toMatch(/sent again shortly\.$/)
    expect(autoRetryNote({ ...capped, autoRetryAt: undefined }, true, dec21)).toMatch(/sent again shortly\.$/)
  })

  it("times from autoRetryAt, not readyAt (which can be a repeat's)", () => {
    const g = { ...capped, readyAt: "2026-12-21T13:00:00.000Z", autoRetryAt: "2026-12-22T09:30:00.000Z" }
    const note = autoRetryNote(g, true, dec21)!
    expect(note).toContain(formatDateTime(g.autoRetryAt))
    expect(note).not.toContain(formatDateTime(g.readyAt))
  })

  it("is silent when off, for other reasons, or when all were resent already", () => {
    expect(autoRetryNote(capped, false)).toBeNull()
    expect(autoRetryNote(capped, undefined)).toBeNull()
    expect(autoRetryNote(group(), true)).toBeNull()
    expect(autoRetryNote({ ...capped, repeatCount: 10 }, true)).toBeNull()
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
