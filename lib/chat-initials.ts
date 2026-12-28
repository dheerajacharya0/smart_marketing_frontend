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
