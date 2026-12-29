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
  if (/\/maps\/dir\//.test(text)) {
    // Where the way leads, longitude first; the rest is where it starts.
    const [, longitude, latitude] = [...text.matchAll(new RegExp(`!1d${NUMBER}!2d${NUMBER}`, "g"))].at(-1) ?? []
    if (latitude) return { latitude: Number(latitude), longitude: Number(longitude) }
  }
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
export const shortMapLink = (text: string) => {
  const found = /(?:https?:\/\/)?\b(maps\.app\.goo\.gl\/[\w-]+|goo\.gl\/maps\/[\w-]+)/i.exec(text)
  return found ? `https://${found[1]}` : null
}

const MAP_PAGE = /^https?:\/\/(?:(?:www|maps)\.)?google\.[a-z.]{2,6}\/(?:maps|\?)/i

/** The words in a map link that has no numbers, as phones share them; empty when it has neither. */
export function placeInLink(text: string): string | null {
  if (!MAP_PAGE.test(text.trim())) return null
  const words = /\/(?:place|search)\/([^/@?]+)/.exec(text)?.[1] ?? /[?&](?:q|query)=([^&#]+)/.exec(text)?.[1] ?? ""
  return decoded(words.replace(/\+/g, " ")).trim()
}

export const mapUrl = (spot: { latitude: number; longitude: number }) =>
  `https://www.google.com/maps/search/?api=1&query=${spot.latitude},${spot.longitude}`
