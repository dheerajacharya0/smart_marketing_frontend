// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, renderHook } from "@testing-library/react"

const user = vi.hoisted(() => ({ id: "u1" }))
vi.mock("@/services/api", () => ({ getUserDataFromCookie: () => user }))

import { formDrafts } from "@/lib/form-drafts"
import { useFormDraft, useFormDraftIds } from "./use-form-draft"

type Form = { text: string }
const blank: Form = { text: "" }
const open = (base = blank, from?: string) => renderHook(() => useFormDraft<Form>("x", base, from)).result.current

beforeEach(() => {
  window.localStorage.clear()
  user.id = "u1"
})
afterEach(cleanup)

describe("useFormDraft", () => {
  it("brings back what was typed, and forgets it once the form is as it began", () => {
    open().keep({ text: "Hello" })
    const again = open()
    expect(again.saved).toEqual({ text: "Hello" })
    again.keep(blank)
    expect(open().saved).toBeNull()
  })

  it("is one person's only", () => {
    open().keep({ text: "private" })
    user.id = "u2"
    expect(open().saved).toBeNull()
  })

  it("leaves the last draft alone until another start has something of its own", () => {
    open().keep({ text: "mine" })
    const starter = { text: "Starter" }
    const started = open(starter, "a")
    expect(started.saved).toBeNull()
    started.keep(starter)
    expect(open().saved).toEqual({ text: "mine" })
    started.keep({ text: "Starter, changed" })
    expect(open(starter, "a").saved).toEqual({ text: "Starter, changed" })
    expect(open().saved).toEqual({ text: "Starter, changed" })
  })

  it("submitting forgets it, but not what was typed since", () => {
    const form = open()
    form.keep({ text: "sent" })
    form.keep({ text: "sent, and more" })
    form.forget({ text: "sent" })
    expect(open().saved).toEqual({ text: "sent, and more" })
    form.forget({ text: "sent, and more" })
    expect(open().saved).toBeNull()
  })

  it("knows when the original was changed since, and still does after more typing", () => {
    open({ text: "v1" }).keep({ text: "v1 edited" })
    expect(open({ text: "v1" }).outdated).toBe(false)
    const later = open({ text: "v2" })
    expect(later.outdated).toBe(true)
    later.keep({ text: "v1 edited more" })
    expect(open({ text: "v2" }).outdated).toBe(true)
  })

  it("ignores what isn't a draft", () => {
    formDrafts.save("u1", "x", "{cut short")
    expect(open().saved).toBeNull()
    formDrafts.save("u1", "x", '{"value":"text"}')
    expect(open().saved).toBeNull()
  })

  it("tells the list when one appears or goes, not with every letter", () => {
    let drawn = 0
    const { result } = renderHook(() => {
      drawn++
      return useFormDraftIds()
    })
    const form = open()
    act(() => form.keep({ text: "a" }))
    expect(result.current.has("x")).toBe(true)
    const before = drawn
    act(() => form.keep({ text: "ab" }))
    expect(drawn).toBe(before)
    act(() => form.discard())
    expect(result.current.has("x")).toBe(false)
  })
})
