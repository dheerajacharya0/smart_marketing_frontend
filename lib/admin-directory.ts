import type { AdminDirectoryAccount } from "@/services/api"

const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "")

/**
 * Does this account match the search? Owner and teammate emails and names,
 * account id, and every
 * number's digits, business name and WABA id: an admin usually has exactly one
 * of those from a ticket. A number matches on its last digits too, so
 * "9351126718" finds "+91 93511 26718".
 */
export function accountMatches(a: AdminDirectoryAccount, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const qDigits = digits(q)
  const text = [a.accountName, a.accountId, a.owner?.email, a.owner?.name, a.plan]
    .concat(a.members.flatMap((m) => [m.email, m.name]))
    .concat(a.numbers.flatMap((n) => [n.verifiedName, n.wabaId, n.phoneNumberId]))
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
  if (text.includes(q)) return true
  return qDigits.length >= 4 && a.numbers.some((n) => digits(n.displayPhoneNumber).includes(qDigits))
}


/** A number that is actually live: registered on the Cloud API and not disconnected. */
export function isLiveNumber(status: string): boolean {
  return status.toLowerCase() === "registered"
}
