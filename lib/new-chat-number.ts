/** Whom the new chat page should start with. Not in the URL: it is someone's number. */
let next: string | null = null

export function startChatWith(waId: string) {
  next = waId
}

/** Once: coming back to the page later starts empty. */
export function takeNewChatNumber(): string | null {
  const waId = next
  next = null
  return waId
}
