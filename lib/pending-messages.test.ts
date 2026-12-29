import { describe, expect, it } from "vitest"

import type { ConversationMessage } from "@/hooks/use-chat-messages"
import { withPending, type PendingMessage } from "./pending-messages"

const message = (id: string, content: string, more: Partial<ConversationMessage> = {}): ConversationMessage => ({
  id, content, sender: "me", timestamp: new Date(id === "old" ? 1000 : 2000), waMessageId: `wa-${id}`, ...more,
})
const pending = (id: string, content: string, more: Partial<PendingMessage> = {}): PendingMessage => ({
  id, content, sender: "me", timestamp: new Date(0), sentAfter: 1000, ...more,
})
const none = new Map<string, string>()
const ids = (list: ConversationMessage[]) => list.map((m) => m.shownAs ?? m.id)

describe("withPending", () => {
  const old = message("old", "ok")

  it("puts what is being sent at the end", () => {
    expect(ids(withPending([old], [pending("p1", "ok")], none))).toEqual(["old", "p1"])
  })

  it("knows the saved one by its words until the answer comes, then by its id", () => {
    const thread = [old, message("new", "ok")]
    expect(ids(withPending(thread, [pending("p1", "ok ")], none))).toEqual(["old", "p1"])
    const answered = new Map([["wa-new", "p1"]])
    expect(ids(withPending(thread, [pending("p1", "ok", { sentAfter: undefined })], answered))).toEqual(["old", "p1"])
    expect(ids(withPending(thread, [], answered))).toEqual(["old", "p1"])
  })

  it("isn't confused by the same words from before, loaded only now", () => {
    const older = message("older", "ok", { timestamp: new Date(500) })
    expect(ids(withPending([older, old], [pending("p1", "ok")], none))).toEqual(["older", "old", "p1"])
  })

  it("never takes someone else's message for it", () => {
    const others = [
      message("customer", "ok", { sender: "them" }),
      message("ai", "ok", { sentByAi: true }),
      message("other", "not ok"),
      message("photo", "ok", { media: { type: "image" } }),
    ]
    expect(ids(withPending(others, [pending("p1", "ok")], none)).at(-1)).toBe("p1")
  })

  it("the same words twice: one saved message stands for one of them", () => {
    const thread = [old, message("a", "ok")]
    // The second leaves after the first was answered, but before the first is saved here.
    const answered = new Map([["wa-a", "p1"]])
    expect(ids(withPending(thread, [pending("p1", "ok", { sentAfter: undefined }), pending("p2", "ok")], answered))).toEqual(["old", "p1", "p2"])
  })

  it("a voice message is known by its kind; one that failed stays", () => {
    const voice = { media: { type: "audio" as const, voice: true } }
    const thread = [old, message("v", "[audio]", voice)]
    expect(ids(withPending(thread, [pending("p1", "[audio]", voice)], none))).toEqual(["old", "p1"])
    expect(ids(withPending(thread, [pending("p1", "[audio]", { ...voice, status: "failed", sentAfter: undefined })], none))).toEqual(["old", "v", "p1"])
  })
})
