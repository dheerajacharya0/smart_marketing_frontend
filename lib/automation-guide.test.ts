import { describe, expect, it } from "vitest"
import { API_BASE_URL } from "@/config/api-config"
import { AUTOMATION_ACTIONS, AUTOMATION_KEY_HEADER, AUTOMATION_TOOLS } from "@/lib/automation-guide"
import { KEY_HEADER } from "@/lib/api-quickstart"

describe("automation guide", () => {
  it("covers the four tools, each with a trigger and an action", () => {
    expect(AUTOMATION_TOOLS.map((t) => t.id)).toEqual(["zapier", "make", "pabbly", "n8n"])
    for (const tool of AUTOMATION_TOOLS) {
      expect(tool.trigger).not.toBe("")
      expect(tool.action).not.toBe("")
    }
  })

  it("builds action URLs from the shared endpoint builders", () => {
    for (const action of AUTOMATION_ACTIONS) {
      expect(action.url.startsWith(API_BASE_URL)).toBe(true)
    }
  })

  it("sends the key in the same header the quickstart documents", () => {
    expect(AUTOMATION_KEY_HEADER).toBe(KEY_HEADER)
  })

  it("lists accountId for the send routes but not for contacts, which refuses it", () => {
    const fieldsOf = (id: string) => AUTOMATION_ACTIONS.find((a) => a.id === id)!.fields.map((f) => f.name)
    expect(fieldsOf("send")).toContain("accountId")
    expect(fieldsOf("send-template")).toContain("accountId")
    expect(fieldsOf("contact")).not.toContain("accountId")
  })

  it("matches the contact route's own field names", () => {
    // ZapierUpsertContactDto on the backend; anything else is a 400.
    const contact = AUTOMATION_ACTIONS.find((a) => a.id === "contact")!
    expect(contact.fields.map((f) => f.name)).toEqual(["phone", "name", "tags", "attributes", "optedIn"])
  })
})
