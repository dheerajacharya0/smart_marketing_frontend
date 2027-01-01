"use client"

import type { ReactNode } from "react"
import { DetailSection } from "@/components/detail-pane"
import { LoadFailed } from "@/components/load-failed"
import { useAccountId } from "@/hooks/use-account-id"

/** For a page about the account: when looking it up fails, that is never told as having none. */
export function AccountNeeded({ children }: { children: ReactNode }) {
  const { accountId, error, retry } = useAccountId()
  if (accountId || !error) return <>{children}</>
  return (
    <DetailSection>
      <LoadFailed message="Couldn't load your account. Everything on it keeps running." onRetry={() => void retry()} />
    </DetailSection>
  )
}
