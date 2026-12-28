import { describe, expect, it } from "vitest"
import { mapChatEvents } from "./use-chat-messages"

const at = (n: number) => new Date(n * 1000).toISOString()
const text = { id: "e1", direction: "outbound", waMessageId: "w1", receivedAt: at(1), payload: { body: "Hello" } }
const react = (n: number, emoji: string | undefined, direction = "inbound", message_id = "w1") => ({
  id: `r${n}`, direction, waMessageId: `wr${n}`, receivedAt: at(n), payload: { type: "reaction", reaction: { message_id, emoji } },
})

describe("reactions", () => {
  it("sit on their message, one from each side, the latest winning", () => {
    const messages = mapChatEvents([react(4, "🙏", "outbound"), react(3, "❤️"), react(2, "👍"), text])
    expect(messages).toHaveLength(1)
    expect(messages[0].reactions).toEqual([{ sender: "them", emoji: "❤️" }, { sender: "me", emoji: "🙏" }])
  })

  it("go away when taken back, whether Meta sends an empty emoji or none", () => {
    for (const gone of ["", undefined]) {
      expect(mapChatEvents([react(3, gone), react(2, "👍"), text])[0].reactions).toBeUndefined()
    }
  })

  it("never become a message when theirs isn't loaded", () => {
    expect(mapChatEvents([react(2, "👍", "inbound", "older"), text]).map((m) => m.content)).toEqual(["Hello"])
  })
})
