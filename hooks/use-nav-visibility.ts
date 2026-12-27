"use client"

import { useCallback } from "react"
import { useAccountRole } from "@/hooks/use-account-role"
import { useIsPlatformAdmin } from "@/hooks/use-queries"
import { canOpen } from "@/lib/access"
import { isPlatformAdminOnlyRoute } from "@/lib/platform-admin"

/**
 * Whether to offer a page to this person. Nothing is hidden until the role is
 * known, so an owner (the usual case) never watches items appear.
 */
export function useNavVisibility() {
  const { role } = useAccountRole()
  const { isPlatformAdmin } = useIsPlatformAdmin()
  return useCallback(
    (href: string) => (!role || canOpen(role, href)) && (!isPlatformAdminOnlyRoute(href) || isPlatformAdmin),
    [role, isPlatformAdmin],
  )
}
