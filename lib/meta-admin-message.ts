/**
 * The message a customer forwards to whoever administers their Meta business.
 *
 * Billing and business verification can only be fixed by a full admin of the
 * Meta business portfolio, and the person who sees our banner often isn't
 * one: their Facebook login has partial access, or the admin is an Instagram
 * login (Meta counts those as different people even with the same email).
 * They can't fix it; they can pass it on. This puts everything the admin
 * needs (which account, each fix, a direct link) into one message.
 */

export interface AdminFix {
  /** What to fix, e.g. "No working payment method". */
  label: string
  /** Meta page that opens on this account (see metaFixUrl). */
  url: string
}

export interface AdminMessageInput {
  /** The WhatsApp number, as shown to the customer. */
  number: string
  wabaId?: string | null
  wabaName?: string | null
  businessName?: string | null
  fixes: AdminFix[]
  /** Meta stops sending (true, the default) or only limits it. */
  blocked?: boolean
}

export function adminMessage({
  number,
  wabaId,
  wabaName,
  businessName,
  fixes,
  blocked = true,
}: AdminMessageInput): string {
  const account = wabaId ? (wabaName ? `${wabaName} (ID ${wabaId})` : `ID ${wabaId}`) : null
  const lines = [
    `Hi, Meta is ${blocked ? "blocking" : "limiting"} WhatsApp messages from ${number}. Only a full admin of our Meta business${
      businessName ? ` (${businessName})` : ""
    } can fix it, so could you please do this:`,
  ]
  if (account) lines.push("", `WhatsApp Business account: ${account}`)
  // Two problems with the same fix (131042 and 141006 are both billing) are one step.
  const steps = fixes.filter((f, i) => fixes.findIndex((g) => g.url === f.url) === i)
  lines.push("", ...steps.map((f, i) => `${i + 1}. ${f.label}: ${f.url}`))
  lines.push("", "Each link opens the right account in Meta Business Suite. Let me know once it's done.")
  return lines.join("\n")
}

/** WhatsApp's share link: opens a chat picker with the text filled in. */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}
