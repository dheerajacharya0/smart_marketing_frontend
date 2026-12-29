import { getMediaBlob } from "@/lib/whatsapp-media-cache"

export const BARS = 40
/** About ten minutes of voice. Longer ones keep the plain line. */
const MAX_BYTES = 1.5 * 1024 * 1024
/** Plenty to see how loud it is, and little to hold. */
const RATE = 8000
const SAMPLES_PER_BAR = 400

/** How loud each part is, the loudest being 1. */
export function peaksOf(samples: ArrayLike<number>, bars = BARS): number[] {
  const part = samples.length / bars
  const step = Math.max(1, Math.floor(part / SAMPLES_PER_BAR))
  const loud = Array.from({ length: bars }, (_, bar) => {
    let sum = 0
    let count = 0
    for (let i = Math.floor(bar * part); i < Math.floor((bar + 1) * part); i += step) {
      sum += samples[i] ** 2
      count++
    }
    return count ? Math.sqrt(sum / count) : 0
  })
  const top = Math.max(...loud)
  return loud.map((l) => (top ? l / top : 0))
}

const known = new Map<string, Promise<number[] | null>>()
/** One at a time, and only when the page has nothing else to do. */
let queue: Promise<unknown> = Promise.resolve()
const idle = () =>
  new Promise<void>((done) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => done(), { timeout: 2000 }) : setTimeout(done, 200)))

/** Null where this browser can't read the recording: it still plays. */
export function voicePeaks(mediaId: string, accountId: string): Promise<number[] | null> {
  const before = known.get(mediaId)
  if (before) return before
  const mine = queue.then(async () => {
    const blob = await getMediaBlob(mediaId, accountId).catch(() => null)
    if (!blob) {
      // Not this recording's fault: look again next time.
      known.delete(mediaId)
      return null
    }
    try {
      if (blob.size > MAX_BYTES || typeof OfflineAudioContext === "undefined") return null
      await idle()
      const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer())
      return peaksOf(audio.getChannelData(0))
    } catch {
      return null
    }
  })
  queue = mine
  known.set(mediaId, mine)
  return mine
}
