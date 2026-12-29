import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createCampaign, createCampaignSeries, createPaymentLink, forwardMessage, sendWhatsappContact, sendWhatsappInteractive, sendWhatsappLocation, sendWhatsappMedia, sendWhatsappMessage, sendWhatsappTemplate, uploadWhatsappMedia } from "@/services/api"

const MINUTE = 60_000
beforeEach(() => {
  vi.useFakeTimers()
  // A server that never answers.
  vi.stubGlobal("fetch", vi.fn((_: string, { signal }: RequestInit) => new Promise((_done, fail) => signal!.addEventListener("abort", () => fail(new DOMException("", "AbortError"))))))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
const from = { accountId: "a1", phoneNumberId: "p1", to: "919800000001" }

it("gives a big video the time a weak connection needs, and still ends", async () => {
  const file = new File([new Uint8Array(15 * 1024 * 1024)], "a.mp4", { type: "video/mp4" })
  let ended = ""
  void uploadWhatsappMedia({ accountId: "a1", phoneNumberId: "p1", type: "video", file }).catch((e: Error) => (ended = e.message))
  await vi.advanceTimersByTimeAsync(5 * MINUTE)
  expect(ended).toBe("")
  await vi.advanceTimersByTimeAsync(2 * MINUTE)
  expect(ended).toMatch(/timed out/)
})

it.each<[string, () => Promise<unknown>]>([
  ["text", () => sendWhatsappMessage({ ...from, message: "Hi" })],
  ["file", () => sendWhatsappMedia({ ...from, type: "image", mediaId: "m1" })],
  ["location", () => sendWhatsappLocation({ ...from, latitude: 1, longitude: 2 })],
  ["contact", () => sendWhatsappContact({ ...from, name: "Sample", phone: "919800000002", onWhatsapp: true })],
  ["buttons", () => sendWhatsappInteractive({ ...from, kind: "buttons", bodyText: "Hi", buttons: [] })],
  ["template", () => sendWhatsappTemplate({ ...from, templateName: "t", languageCode: "en" })],
  ["payment link", () => createPaymentLink({ ...from, amount: "1", description: "Sample" })],
  ["forward", () => forwardMessage("c1", "m1", "a1", ["c2"])],
])("never says to send a %s again when nobody knows whether it went", async (_, send) => {
  let ended = ""
  void send().catch((e: Error) => (ended = e.message))
  await vi.advanceTimersByTimeAsync(30_000)
  expect(ended).toBe("")
  await vi.advanceTimersByTimeAsync(2 * MINUTE)
  expect(ended).toMatch(/may have been sent/)
})

it.each<[string, () => Promise<unknown>]>([
  ["campaign", () => createCampaign({} as Parameters<typeof createCampaign>[0])],
  ["repeating campaign", () => createCampaignSeries({} as Parameters<typeof createCampaignSeries>[0])],
])("never says to create a %s again when nobody knows whether it was", async (_, create) => {
  let ended = ""
  void create().catch((e: Error) => (ended = e.message))
  await vi.advanceTimersByTimeAsync(2 * MINUTE)
  expect(ended).toBe("")
  await vi.advanceTimersByTimeAsync(2 * MINUTE)
  expect(ended).toMatch(/may have been created/)
})

it("says the same when the connection drops on the way, but not when it was never there", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")))
  await expect(sendWhatsappMessage({ ...from, message: "Hi" })).rejects.toThrow(/may have been sent/)
  // An upload reaches nobody by itself: trying again is fine.
  const file = new File(["x"], "a.png", { type: "image/png" })
  await expect(uploadWhatsappMedia({ accountId: "a1", phoneNumberId: "p1", type: "image", file })).rejects.toThrow(/Check your internet and try again/)
  vi.stubGlobal("navigator", { onLine: false })
  await expect(sendWhatsappMessage({ ...from, message: "Hi" })).rejects.toThrow(/nothing was sent/)
  expect(fetch).toHaveBeenCalledTimes(2)
})
