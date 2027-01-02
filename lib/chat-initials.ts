/** Two letters for someone's initials; the number's last two digits without a name. */
export function chatInitials(name: string): string {
  const words = name.replace(/^\+/, "").trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return "?"
  if (/^\d+$/.test(words[0])) return words[0].slice(-2)
  return words
    .slice(0, 2)
    .map((w) => [...w][0].toUpperCase())
    .join("")
}

/** A colour for a name: always the same one for the same name. */
export function avatarHue(name: string): number {
  let sum = 0
  for (const char of name) sum = (sum * 31 + (char.codePointAt(0) ?? 0)) % 9973
  // Twelve steps round the wheel: closer ones look alike.
  return (sum % 12) * 30
}
