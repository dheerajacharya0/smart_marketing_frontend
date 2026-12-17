// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { AiUsageSummary, formatResetDay } from "./ai-usage-summary"

/** This month's AI auto-reply messages on the settings card. */

const base = { used: 120, limit: 1000, replies: 90, handoffs: 30, resetsOn: "2027-01-01" }

afterEach(cleanup)

describe("formatResetDay", () => {
  it("shows the day as given, whatever the browser's time zone", () => {
    expect(formatResetDay("2027-01-01")).toBe("1 Jan")
    expect(formatResetDay("2026-10-01")).toBe("1 Oct")
  })

  it("keeps a value it can't read as it is", () => {
    expect(formatResetDay("soon")).toBe("soon")
  })
})

describe("AiUsageSummary", () => {
  it("shows the month's total against the plan and this number's answers and handoffs", () => {
    render(<AiUsageSummary usage={base} />)
    expect(screen.getByText("120 of 1,000 AI messages used this month")).toBeTruthy()
    expect(screen.getByText("Resets 1 Jan")).toBeTruthy()
    expect(screen.getByText(/This number: 90 answers, 30 chats handed to your team\./)).toBeTruthy()
    expect(screen.getByText(/shared by all your numbers/)).toBeTruthy()
    expect(screen.getByRole("progressbar", { name: "AI messages used this month" })).toBeTruthy()
    expect(screen.queryByText(/Almost used up/)).toBeNull()
    expect(screen.queryByText(/Limit reached/)).toBeNull()
  })

  it("says one answer and one chat in the singular", () => {
    render(<AiUsageSummary usage={{ ...base, replies: 1, handoffs: 1 }} />)
    expect(screen.getByText(/This number: 1 answer, 1 chat handed to your team\./)).toBeTruthy()
  })

  it("warns from 80% of the allowance", () => {
    render(<AiUsageSummary usage={{ ...base, used: 800 }} />)
    expect(screen.getByText(/Almost used up\. After 1,000, customers' messages wait for your team until 1 Jan\./)).toBeTruthy()
    expect(screen.queryByText(/Limit reached/)).toBeNull()
  })

  it("says the limit is reached, with a link to the plans", () => {
    render(<AiUsageSummary usage={{ ...base, used: 1000 }} />)
    expect(screen.getByText(/Limit reached\. Until 1 Jan/)).toBeTruthy()
    expect(screen.getByRole("link", { name: "See plans" }).getAttribute("href")).toBe("/dashboard/settings/plan")
    expect(screen.queryByText(/Almost used up/)).toBeNull()
    // Red even under the vivid theme, whose brand gradient covers bar colours.
    const bar = screen.getByRole("progressbar").className
    expect(bar).toContain("[&_.progress-indicator]:!bg-none")
    expect(bar).toContain("[&_.progress-indicator]:bg-destructive")
  })

  it("shows a count with no bar or warning when the plan has no cap", () => {
    render(<AiUsageSummary usage={{ ...base, limit: null, used: 99999 }} />)
    expect(screen.getByText("99,999 AI messages this month")).toBeTruthy()
    expect(screen.queryByRole("progressbar")).toBeNull()
    expect(screen.queryByText(/shared by all your numbers/)).toBeNull()
    expect(screen.queryByText(/Limit reached|Almost used up/)).toBeNull()
  })
})
