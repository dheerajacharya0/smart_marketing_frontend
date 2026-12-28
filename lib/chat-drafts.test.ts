// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"
import { clearDrafts, MAX_DRAFTS, readDrafts, saveDraft, subscribeDrafts } from "./chat-drafts"

beforeEach(() => window.localStorage.clear())

describe("chat drafts", () => {
  it("keeps one per chat and forgets it when the box is empty", () => {
    saveDraft("u1", "c1", "Hello\nthere")
    saveDraft("u1", "c2", "Hi")
    expect(readDrafts("u1")).toEqual({ c1: "Hello\nthere", c2: "Hi" })
    saveDraft("u1", "c1", "  \n")
    expect(readDrafts("u1")).toEqual({ c2: "Hi" })
  })

  it("never shows one person's to another", () => {
    saveDraft("u1", "c1", "private")
    expect(readDrafts("u2")).toEqual({})
    expect(readDrafts(undefined)).toEqual({})
    saveDraft("u2", "c1", "mine")
    expect(readDrafts("u1")).toEqual({})
    clearDrafts()
    expect(readDrafts("u2")).toEqual({})
  })

  it("tells the list only when something changed, and returns the same object until then", () => {
    const changed = vi.fn()
    const stop = subscribeDrafts(changed)
    saveDraft("u1", "c1", "Hi")
    const before = readDrafts("u1")
    saveDraft("u1", "c1", "Hi")
    expect(changed).toHaveBeenCalledTimes(1)
    expect(readDrafts("u1")).toBe(before)
    stop()
  })

  it("survives storage that is full, blocked or not ours, and drops the oldest", () => {
    window.localStorage.setItem("chat-drafts", "{not json")
    expect(readDrafts("u1")).toEqual({})
    for (let i = 0; i <= MAX_DRAFTS; i++) saveDraft("u1", `c${i}`, "x")
    const kept = Object.keys(readDrafts("u1"))
    expect(kept).toHaveLength(MAX_DRAFTS)
    expect(kept).not.toContain("c0")
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full")
    })
    expect(() => saveDraft("u1", "z", "x")).not.toThrow()
    set.mockRestore()
  })
})
