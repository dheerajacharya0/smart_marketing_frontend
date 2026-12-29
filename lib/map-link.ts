export interface Spot {
  latitude: number
  longitude: number
  name?: string
}

const NUMBER = String.raw`(-?\d{1,3}(?:\.\d+)?)`
/** The pin first; `@` is only the middle of the map on screen. */
const PATTERNS = [
  new RegExp(`!3d${NUMBER}!4d${NUMBER}`),
  new RegExp(String.raw`[?&](?:q|query|ll|destination|daddr)=(?:loc:)?${NUMBER},\s*\+?${NUMBER}`),
  new RegExp(String.raw`/(?:place|search|dir)/(?:[^@]*/)?${NUMBER},\s*\+?${NUMBER}`),
  new RegExp(`@${NUMBER},${NUMBER}`),
  new RegExp(String.raw`^\s*\(?${NUMBER}\s*[,\s]\s*${NUMBER}\)?\s*$`),
]

function decoded(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** The spot in a Google Maps link, or in "24.59, 72.71" as the map copies it. */
export function parseSpot(raw: string): Spot | null {
  const text = decoded(raw.trim())
  for (const pattern of PATTERNS) {
    const found = pattern.exec(text)
    if (!found) continue
    const [latitude, longitude] = [Number(found[1]), Number(found[2])]
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
    const place = /\/place\/([^/@]+)/.exec(raw)?.[1]
    const name = place && decoded(place.replace(/\+/g, " ")).trim()
    return { latitude, longitude, ...(name && !/^[-\d.,°'"NSEW\s]+$/.test(name) && { name }) }
  }
  return null
}

/** The short link a phone shares: the spot is only behind it. */
export const isShortMapLink = (text: string) => /\b(?:maps\.app\.)?goo\.gl\//i.test(text)

export const mapUrl = (spot: { latitude: number; longitude: number }) =>
  `https://www.google.com/maps/search/?api=1&query=${spot.latitude},${spot.longitude}`
