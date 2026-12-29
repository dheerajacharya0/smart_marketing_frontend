/**
 * WhatsApp takes a voice note as Opus sound in an Ogg file. Browsers record
 * the same Opus sound, but in a WebM file: this moves the sound across as it
 * is, so nothing is converted and nothing leaves the device for it.
 */

/** EBML elements we go into, and the ones we read. Everything else is skipped. */
const SEGMENT = 0x18538067
const CLUSTER = 0x1f43b675
const TRACKS = 0x1654ae6b
const TRACK_ENTRY = 0xae
const BLOCK_GROUP = 0xa0
const CONTAINERS = new Set([SEGMENT, CLUSTER, TRACKS, TRACK_ENTRY, BLOCK_GROUP])
const CODEC_PRIVATE = 0x63a2
const SIMPLE_BLOCK = 0xa3
const BLOCK = 0xa1

function readWebm(data: Uint8Array): { head: Uint8Array | null; packets: Uint8Array[] } {
  const packets: Uint8Array[] = []
  let head: Uint8Array | null = null
  let at = 0
  /** A variable-length number: the first byte's leading zeros give its length. */
  const vint = (keepMarker: boolean): number => {
    const first = data[at]
    const length = Math.clz32(first) - 23
    if (first === undefined || length > 8 || at + length > data.length) throw new Error("Not a WebM recording")
    let value = keepMarker ? first : first & (0xff >> length)
    let unknown = !keepMarker && value === 0xff >> length
    for (let i = 1; i < length; i++) {
      value = value * 256 + data[at + i]
      unknown &&= data[at + i] === 0xff
    }
    at += length
    // A live recording doesn't know its own length: read on to the end.
    return unknown ? Infinity : value
  }
  while (at < data.length) {
    const id = vint(true)
    const size = vint(false)
    if (CONTAINERS.has(id)) continue
    const end = Math.min(at + size, data.length)
    if (id === CODEC_PRIVATE) head = data.subarray(at, end)
    if (id === SIMPLE_BLOCK || id === BLOCK) {
      vint(false) // track
      // Two bytes of time, one of flags. One packet per block: browsers don't lace.
      const packet = data.subarray(at + 3, end)
      if (packet.length) packets.push(packet)
    }
    at = end
  }
  return { head, packets }
}

/** How long one Opus packet plays, in 48,000ths of a second (RFC 6716, 3.1). */
export function opusSamples(packet: Uint8Array): number {
  const config = packet[0] >> 3
  const frame = config < 12 ? [480, 960, 1920, 2880][config & 3] : config < 16 ? [480, 960][config & 1] : [120, 240, 480, 960][config & 3]
  const code = packet[0] & 3
  return frame * (code === 0 ? 1 : code === 3 ? (packet[1] ?? 0) & 63 : 2)
}

const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let r = i << 24
  for (let bit = 0; bit < 8; bit++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1
  return r
})

function crcOf(page: Uint8Array): number {
  let crc = 0
  for (const byte of page) crc = (crc << 8) ^ CRC[((crc >>> 24) ^ byte) & 0xff]
  return crc >>> 0
}

const FIRST = 2
const LAST = 4

function oggPage(packets: Uint8Array[], granule: number, sequence: number, flags: number): Uint8Array {
  const lacing = packets.flatMap((p) => [...Array<number>(Math.floor(p.length / 255)).fill(255), p.length % 255])
  const page = new Uint8Array(27 + lacing.length + packets.reduce((n, p) => n + p.length, 0))
  const view = new DataView(page.buffer)
  page.set(ascii("OggS"))
  page[5] = flags
  view.setUint32(6, granule >>> 0, true)
  view.setUint32(10, Math.floor(granule / 2 ** 32), true)
  view.setUint32(14, 1, true)
  view.setUint32(18, sequence, true)
  page[26] = lacing.length
  page.set(lacing, 27)
  let at = 27 + lacing.length
  for (const p of packets) {
    page.set(p, at)
    at += p.length
  }
  view.setUint32(22, crcOf(page), true)
  return page
}

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))
const joined = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]))
const le32 = (n: number) => new Uint8Array(new Uint32Array([n]).buffer)

/** About a second of sound in each page, as the encoder tools do. */
const PAGE_SAMPLES = 48_000

export function webmToOgg(webm: Uint8Array): Uint8Array<ArrayBuffer>[] {
  const { head, packets } = readWebm(webm)
  if (!packets.length) throw new Error("The recording is empty")
  const preSkip = head && head.length >= 12 ? [head[10], head[11]] : [0x38, 0x01]
  // One channel, always: WhatsApp takes no other. A player mixes two into it.
  const opusHead = joined(ascii("OpusHead"), Uint8Array.of(1, 1, ...preSkip), le32(48_000), Uint8Array.of(0, 0, 0))
  const vendor = ascii("voice-note")
  const pages = [oggPage([opusHead], 0, 0, FIRST), oggPage([joined(ascii("OpusTags"), le32(vendor.length), vendor, le32(0))], 0, 1, 0)]

  let granule = 0
  let batch: Uint8Array[] = []
  let samples = 0
  let slots = 0
  const flush = (flags: number) => {
    granule += samples
    pages.push(oggPage(batch, granule, pages.length, flags))
    batch = []
    samples = slots = 0
  }
  for (const packet of packets) {
    const needs = Math.floor(packet.length / 255) + 1
    // A page has room for 255 length bytes.
    if (batch.length && (samples >= PAGE_SAMPLES || slots + needs > 255)) flush(0)
    batch.push(packet)
    samples += opusSamples(packet)
    slots += needs
  }
  flush(LAST)
  return pages as Uint8Array<ArrayBuffer>[]
}

/**
 * The microphone mixed down to one channel. Asking the microphone for one is
 * not enough: Chrome records two all the same, and WhatsApp takes only one.
 */
export function oneChannel(microphone: MediaStream, context: AudioContext): MediaStream {
  const mixed = context.createMediaStreamDestination()
  mixed.channelCount = 1
  context.createMediaStreamSource(microphone).connect(mixed)
  return mixed.stream
}

/** What to record in, best first. Only WebM/Opus becomes a true voice note. */
export function recordingType(): string | undefined {
  return ["audio/webm;codecs=opus", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type))
}

/**
 * The recording as a file WhatsApp takes. An older iPhone records only
 * MP4/AAC: that goes as an ordinary audio message, which plays the same.
 */
export async function toVoiceFile(recording: Blob): Promise<{ file: File; voice: boolean }> {
  if (recording.type.startsWith("audio/webm")) {
    const pages = webmToOgg(new Uint8Array(await recording.arrayBuffer()))
    return { file: new File(pages, "voice-note.ogg", { type: "audio/ogg" }), voice: true }
  }
  return { file: new File([recording], "voice-note.m4a", { type: "audio/mp4" }), voice: false }
}
