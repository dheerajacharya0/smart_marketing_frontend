/**
 * What to call a customer. WhatsApp lets people use "," or "." as their name,
 * which tells the team nothing, so those show the number. Emoji names stay.
 */
export function contactLabel(name: string | null | undefined, waId: string): string {
  return realName(name) ?? `+${waId.replace(/^\+/, "")}`
}

/** The name when it says something, otherwise null. */
export function realName(name: string | null | undefined): string | null {
  const clean = name?.trim()
  return clean && /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(clean) ? clean : null
}
