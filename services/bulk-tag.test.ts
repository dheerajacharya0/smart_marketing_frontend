import { afterEach, expect, it, vi } from "vitest"
import { bulkTagContacts } from "./api"

afterEach(() => vi.unstubAllGlobals())

it("labels more people than the backend takes at once, in parts", async () => {
  const sent: { contactIds?: string[] }[] = []
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string)
    sent.push(body)
    return new Response(JSON.stringify({ updated: body.contactIds?.length ?? 7 }), { status: 200, headers: { "content-type": "application/json" } })
  })
  const contactIds = Array.from({ length: 2300 }, (_, i) => `k${i}`)
  expect(await bulkTagContacts({ accountId: "a1", contactIds, add: ["vip"] })).toEqual({ updated: 2300 })
  expect(sent.map((s) => s.contactIds?.length)).toEqual([1000, 1000, 300])
  expect(await bulkTagContacts({ accountId: "a1", filters: { tag: "old" }, add: ["vip"] })).toEqual({ updated: 7 })
  expect(sent[3]).toEqual({ accountId: "a1", tag: "old", add: ["vip"] })
})
