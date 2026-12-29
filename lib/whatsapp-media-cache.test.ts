import { afterEach, beforeEach, expect, it, vi } from "vitest"

const { download } = vi.hoisted(() => ({ download: vi.fn() }))
vi.mock("@/services/api", async (original) => ({ ...(await original<typeof import("@/services/api")>()), fetchWhatsappMediaBlob: download }))
vi.mock("@/lib/media-device-cache", () => ({ readCachedMedia: async () => null, writeCachedMedia: async () => {} }))
import { ApiError } from "@/services/api"
import { getMediaBlob } from "./whatsapp-media-cache"

beforeEach(() => {
  vi.useFakeTimers()
  download.mockReset()
})
afterEach(() => void vi.useRealTimers())

it("asks again a little later when it asked for too many at once", async () => {
  const file = new Blob(["x"])
  download.mockRejectedValueOnce(new ApiError("Too many", 429)).mockResolvedValue(file)
  const got = getMediaBlob("m1", "a1")
  await vi.advanceTimersByTimeAsync(9_000)
  expect(download).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(2_000)
  expect(await got).toBe(file)
  expect(await getMediaBlob("m1", "a1")).toBe(file)
  expect(download).toHaveBeenCalledTimes(2)
})

it("doesn't wait for a file that is gone, and tries afresh next time", async () => {
  download.mockRejectedValue(new ApiError("Gone", 404))
  await expect(getMediaBlob("m2", "a1")).rejects.toThrow("Gone")
  await expect(getMediaBlob("m2", "a1")).rejects.toThrow("Gone")
  expect(download).toHaveBeenCalledTimes(2)
})
