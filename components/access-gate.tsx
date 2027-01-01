"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Lock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SettingsPage } from "@/components/settings/settings-page"
import { SheetPage } from "@/components/sheet-page"
import { isSettings, isSheet } from "@/lib/two-pane-routes"
import { EmptyState } from "@/components/empty-state"
import { useAccountRole } from "@/hooks/use-account-role"
import { routeAccess, roleAllows } from "@/lib/access"

/**
 * Stands in for a page the signed-in user's role can't use. The sidebar
 * already hides these, but a bookmark, an old link or a typed URL still
 * lands here — and the page itself would render, fire requests that all
 * answer 403, and fill with error states that read as the product being
 * broken rather than as "not yours".
 *
 * Renders the page until the role is known: the backend is the real gate, and
 * an owner (the usual case) shouldn't wait on a role check to see anything.
 */
export function AccessGate({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? ""
  const { role } = useAccountRole()
  const level = routeAccess(pathname)

  if (!role || roleAllows(role, level)) return <>{children}</>

  const notYours = (
    <EmptyState
      plain
      icon={Lock}
      title={level === "owner" ? "Only the account owner can open this" : "This page is for the account's owner and admins"}
      description={`You're on this account as ${role === "agent" ? "an agent" : "an admin"}. Ask the owner if you need access to it.`}
      action={
        <Button asChild>
          <Link href="/dashboard">Back to the dashboard</Link>
        </Button>
      }
      className="py-16"
    />
  )
  // The same frame as the page itself, so a phone keeps its way back to the list.
  if (isSettings(pathname)) return <SettingsPage title="Not open to you">{notYours}</SettingsPage>
  if (isSheet(pathname)) return <SheetPage title="Not open to you">{notYours}</SheetPage>
  return notYours
}
