import { ALLOWED_MIME, MAX_BYTES } from "@/lib/media-upload"

/** WhatsApp refuses a photo with a longer side, whatever its size. */
const MAX_SIDE = 4096
/** Plenty for a phone screen, and what a shrunk photo is brought to. */
const TARGET_SIDE = 2560
/** Under this a photo is never that large, so it isn't opened to look. */
const SURELY_FINE_BYTES = 1024 * 1024
const STICKER_SIDE = 512
const STILL_STICKER_MAX_BYTES = 100 * 1024

async function draw(file: Blob, size: (w: number, h: number) => { canvas: [number, number]; image: [number, number, number, number] }, background?: string) {
  const picture = await createImageBitmap(file)
  const { canvas: [width, height], image } = size(picture.width, picture.height)
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d")
  if (!context) throw new Error("This browser can't open the picture")
  if (background) {
    context.fillStyle = background
    context.fillRect(0, 0, width, height)
  }
  context.drawImage(picture, ...image)
  picture.close()
  return (type: string, quality: number) =>
    new Promise<Blob>((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("This browser can't save the picture"))), type, quality))
}

const renamed = (name: string, extension: string) => `${name.replace(/\.[^.]*$/, "") || "photo"}.${extension}`

/**
 * A photo WhatsApp will take: a large one is made smaller, and a kind it
 * doesn't know (an iPhone's HEIC, where the browser can open it) becomes JPEG.
 * Anything already fine, or not a photo, comes back as it is.
 */
export async function fitPhoto(file: File): Promise<File> {
  // WebP is a sticker here.
  if (!file.type.startsWith("image/") || file.type === "image/webp") return file
  const known = ALLOWED_MIME.image.includes(file.type)
  if (known && file.size <= SURELY_FINE_BYTES) return file
  try {
    let tooLong = false
    const save = await draw(
      file,
      (w, h) => {
        tooLong = Math.max(w, h) > MAX_SIDE
        const scale = Math.min(1, TARGET_SIDE / Math.max(w, h))
        const [width, height] = [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))]
        return { canvas: [width, height], image: [0, 0, width, height] }
      },
      "#fff",
    )
    if (known && !tooLong && file.size <= MAX_BYTES.image) return file
    return new File([await save("image/jpeg", 0.85)], renamed(file.name, "jpg"), { type: "image/jpeg" })
  } catch {
    // The checks that follow say what is wrong with it.
    return file
  }
}

/** A 512 by 512 sticker from any picture, see-through around it. */
export async function makeSticker(file: File): Promise<File> {
  const save = await draw(file, (w, h) => {
    const scale = STICKER_SIDE / Math.max(w, h)
    const [width, height] = [w * scale, h * scale]
    return { canvas: [STICKER_SIDE, STICKER_SIDE], image: [(STICKER_SIDE - width) / 2, (STICKER_SIDE - height) / 2, width, height] }
  })
  for (const quality of [0.9, 0.7, 0.5, 0.3, 0.1]) {
    const blob = await save("image/webp", quality)
    // Safari quietly gives a PNG instead.
    if (blob.type !== "image/webp") throw new Error("This browser can't make stickers. Try Chrome or Edge on a computer or an Android phone.")
    if (blob.size <= STILL_STICKER_MAX_BYTES) return new File([blob], "sticker.webp", { type: "image/webp" })
  }
  throw new Error("This picture is too detailed for a sticker. Try a simpler one.")
}
