"use client"

import { Lock } from "lucide-react"
import { DetailSection } from "@/components/detail-pane"
import { EmptyState } from "@/components/empty-state"
import { SheetPage } from "@/components/sheet-page"
import { useIsPlatformAdmin } from "@/hooks/use-queries"

/**
 * Revenue ledger is mid-build — hidden from customers, visible only to
 * platform admins (`role = 'admin'`, via useIsPlatformAdmin) until development
 * finishes and pricing is decided (see lib/platform-admin.ts). Renders nothing
 * until the role is known, so no one sees a flash of the wrong screen.
 */
export default function RevenueLayout({ children }: { children: React.ReactNode }) {
  const { isPlatformAdmin, resolved } = useIsPlatformAdmin()

  // Nothing until the answer is in, so neither side sees the other's screen.
  if (!resolved) return null
  if (!isPlatformAdmin) {
    return (
      <SheetPage title="Revenue">
        <DetailSection wide>
          <EmptyState
            plain
            icon={Lock}
            title="Coming soon"
            description="Revenue ledger is still in development and isn't available yet."
          />
        </DetailSection>
      </SheetPage>
    )
  }

  return <>{children}</>
}
