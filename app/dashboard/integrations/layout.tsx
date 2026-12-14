"use client"

import { Lock } from "lucide-react"
import { EmptyState } from "@/components/empty-state"
import { useIsPlatformAdmin } from "@/hooks/use-queries"

/**
 * Integrations (store sync, Razorpay payment links) are mid-build — hidden from customers, visible only to
 * platform admins (`role = 'admin'`, via useIsPlatformAdmin) until development
 * finishes and pricing is decided (see lib/platform-admin.ts). Renders nothing
 * until the role is known, so no one sees a flash of the wrong screen.
 */
export default function IntegrationsLayout({ children }: { children: React.ReactNode }) {
  const { isPlatformAdmin, resolved } = useIsPlatformAdmin()

  // Nothing until the answer is in, so neither side sees the other's screen.
  if (!resolved) return null
  if (!isPlatformAdmin) {
    return (
      <EmptyState
        icon={Lock}
        title="Coming soon"
        description="Integrations are still in development and aren't available yet."
      />
    )
  }

  return <>{children}</>
}
