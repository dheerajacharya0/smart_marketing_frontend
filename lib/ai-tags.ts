import type { AiTagDefinition } from "@/services/api"

/** Limits the backend enforces; its answer carries the same numbers. */
export interface AiTagLimits {
  maxTags: number
  maxTagNameChars: number
  maxTagMeaningChars: number
}

/** A tag name as contacts store it: trimmed, lower case. */
export function normalizeTagName(name: string): string {
  return name.trim().toLowerCase()
}

/** The form's rows as the backend stores them. */
export function cleanTags(rows: AiTagDefinition[]): AiTagDefinition[] {
  return rows.map((row) => ({ name: normalizeTagName(row.name), meaning: row.meaning.trim() }))
}

/**
 * What stops the list being saved, worded for the owner, or null. The same
 * checks as the backend's, so the Save button can say why before a request.
 */
export function tagListIssue(rows: AiTagDefinition[], limits: AiTagLimits): string | null {
  if (rows.length > limits.maxTags) return `Up to ${limits.maxTags} labels`
  const seen = new Set<string>()
  for (const [i, row] of cleanTags(rows).entries()) {
    if (!row.name) return `Label ${i + 1} has no name`
    if (row.name.length > limits.maxTagNameChars) {
      return `Label names can be up to ${limits.maxTagNameChars} characters`
    }
    if (!row.meaning) return `Say what "${row.name}" means, so the AI knows when to add it`
    if (row.meaning.length > limits.maxTagMeaningChars) {
      return `Label meanings can be up to ${limits.maxTagMeaningChars} characters`
    }
    if (seen.has(row.name)) return `"${row.name}" is in the list twice`
    seen.add(row.name)
  }
  return null
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ""
  const minutes = Math.floor(Math.max(0, now - then) / 60_000)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  return `${days} ${days === 1 ? "day" : "days"} ago`
}
