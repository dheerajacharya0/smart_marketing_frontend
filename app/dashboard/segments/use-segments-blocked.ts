import { useAccountId } from "@/hooks/use-account-id"

/** Why no segment can be made now: a failed lookup looks just like having no account, and isn't one. */
export function useSegmentsBlocked(): string | undefined {
  const { accountId, resolved, error } = useAccountId()
  if (accountId) return undefined
  if (!resolved) return "Checking your linked accounts…"
  return error ? "Couldn't check your linked accounts. Try again." : "Link a WhatsApp Business or Facebook account first."
}
