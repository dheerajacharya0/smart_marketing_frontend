import { describe, expect, it } from "vitest"
import { cleanTags, normalizeTagName, tagListIssue, timeAgo } from "./ai-tags"

const limits = { maxTags: 3, maxTagNameChars: 10, maxTagMeaningChars: 20 }

describe("AI tag helpers", () => {
  it("stores names like contact tags", () => {
    expect(normalizeTagName("  VIP ")).toBe("vip")
    expect(cleanTags([{ name: " Hot-Lead ", meaning: " wants it now " }])).toEqual([
      { name: "hot-lead", meaning: "wants it now" },
    ])
  })

  it("finds what stops a list being saved, as the backend does", () => {
    expect(tagListIssue([{ name: "vip", meaning: "big" }], limits)).toBeNull()
    expect(tagListIssue([], limits)).toBeNull()
    expect(tagListIssue([{ name: " ", meaning: "x" }], limits)).toBe("Label 1 has no name")
    expect(tagListIssue([{ name: "vip", meaning: " " }], limits)).toMatch(/Say what "vip" means/)
    expect(tagListIssue([{ name: "x".repeat(11), meaning: "m" }], limits)).toMatch(/up to 10 characters/)
    expect(tagListIssue([{ name: "vip", meaning: "m".repeat(21) }], limits)).toMatch(/up to 20 characters/)
    expect(
      tagListIssue(
        [
          { name: "VIP", meaning: "a" },
          { name: "vip ", meaning: "b" },
        ],
        limits,
      ),
    ).toBe('"vip" is in the list twice')
    const four = ["a", "b", "c", "d"].map((name) => ({ name, meaning: "m" }))
    expect(tagListIssue(four, limits)).toBe("Up to 3 labels")
  })

  it("says how long ago, roughly", () => {
    const now = Date.parse("2026-12-21T12:00:00Z")
    expect(timeAgo("2026-12-21T11:59:40Z", now)).toBe("just now")
    expect(timeAgo("2026-12-21T11:55:00Z", now)).toBe("5 min ago")
    expect(timeAgo("2026-12-21T09:00:00Z", now)).toBe("3 h ago")
    expect(timeAgo("2026-12-20T11:00:00Z", now)).toBe("1 day ago")
    expect(timeAgo("2026-12-18T12:00:00Z", now)).toBe("3 days ago")
    // A clock a little ahead of the server's: never "in the future".
    expect(timeAgo("2026-12-21T12:01:00Z", now)).toBe("just now")
    expect(timeAgo("not a date", now)).toBe("")
  })
})
