// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest"
import { isCleared, readCleared, saveCleared } from "./cleared-chats"

describe("cleared chats", () => {
  beforeEach(() => localStorage.clear())

  it("remembers a chat until the customer writes again", () => {
    saveCleared({ c1: 100 })
    const cleared = readCleared()
    expect(isCleared(cleared, { id: "c1", lastAt: 100 })).toBe(true)
    expect(isCleared(cleared, { id: "c1", lastAt: 200 })).toBe(false)
    expect(isCleared(cleared, { id: "c2", lastAt: 100 })).toBe(false)
  })

  it("starts empty on damaged storage", () => {
    localStorage.setItem("home-cleared-chats", "{oops")
    expect(readCleared()).toEqual({})
    localStorage.setItem("home-cleared-chats", "[1]")
    expect(readCleared()).toEqual({})
  })
})
