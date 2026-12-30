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

/** "Sample Shop 24.59123, 72.71456": enough decimals that it is no house number. */
const NAMED = /^\s*([^\n]*?)[\s,:(–-]+(-?\d{1,3}\.\d{3,})\s*[,\s]\s*(-?\d{1,3}\.\d{3,})\)?\s*$/

/** 24°37'45.2"N, or 24.6292° N. */
const DEGREES = /(\d{1,3}(?:\.\d+)?)\s?°\s*(?:(\d{1,2}(?:\.\d+)?)\s?['’′]\s*)?(?:(\d{1,2}(?:\.\d+)?)\s?(?:["”″]|''|’’)\s*)?([NSEW])(?!\p{L})/giu
/** As much of a name as WhatsApp takes. */
const MAX_NAME = 256

function inDegrees(text: string): Spot | null {
  const [north, east] = [...text.matchAll(DEGREES)]
  if (!north || !east || !/[NS]/i.test(north[4]) || !/[EW]/i.test(east[4])) return null
  const number = ([, degrees, minutes = "0", seconds = "0", side]: RegExpExecArray) =>
    Number(((/[SW]/i.test(side) ? -1 : 1) * (Number(degrees) + Number(minutes) / 60 + Number(seconds) / 3600)).toFixed(6))
  const [latitude, longitude] = [number(north), number(east)]
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  const name = text.slice(0, north.index).replace(/[\s,:(–-]+$/, "").trim().slice(0, MAX_NAME)
  return { latitude, longitude, ...(/\p{L}/u.test(name) && { name }) }
}

/** The spot in a Google Maps link, or in "24.59, 72.71" as the map copies it, with or without a name before it. */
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
    const name = place && decoded(place.replace(/\+/g, " ")).trim().slice(0, MAX_NAME)
    return { latitude, longitude, ...(name && !/^[-\d.,°'"NSEW\s]+$/.test(name) && { name }) }
  }
  if (text.length > 400 || /https?:/i.test(text)) return null
  const degrees = inDegrees(text)
  if (degrees) return degrees
  const [, name, latitude, longitude] = NAMED.exec(text) ?? []
  if (!name || !/\p{L}/u.test(name) || Math.abs(Number(latitude)) > 90 || Math.abs(Number(longitude)) > 180) return null
  return { latitude: Number(latitude), longitude: Number(longitude), name: name.trim().slice(0, MAX_NAME) }
}

/** The short link a phone shares: the spot is only behind it. */
export const shortMapLink = (text: string) => {
  const found = /(?:https?:\/\/)?\b(maps\.app\.goo\.gl\/[\w-]+|goo\.gl\/maps\/[\w-]+)/i.exec(text)
  return found ? `https://${found[1]}` : null
}

/** Alone, or after the name of the place. */
const MAP_PAGE = /(?:^|\s)https?:\/\/(?:(?:www|maps)\.)?google\.[a-z.]{2,6}\/(?:maps|\?)/i

/** The words in a map link that has no numbers, as phones share them; empty when it has neither. */
export function placeInLink(text: string): string | null {
  const at = MAP_PAGE.exec(text)?.index
  if (at === undefined) return null
  const link = text.slice(at).trim().split(/\s/)[0]
  const words = /\/(?:place|search)\/([^/@?]+)/.exec(link)?.[1] ?? /[?&](?:q|query)=([^&#]+)/.exec(link)?.[1] ?? ""
  return decoded(words.replace(/\+/g, " ")).trim()
}

export const mapUrl = (spot: { latitude: number; longitude: number }) =>
  `https://www.google.com/maps/search/?api=1&query=${spot.latitude},${spot.longitude}`
