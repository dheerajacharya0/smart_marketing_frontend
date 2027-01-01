"use client"

import Link from "next/link"
import { Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DetailSection } from "@/components/detail-pane"
import { SettingsPage } from "@/components/settings/settings-page"
import { EmptyState } from "@/components/empty-state"

/**
 * Platform-wide user administration — not built.
 *
 * This page used to render five invented users ("John Doe", "Jane Smith", …)
 * with fake statuses and subscription tiers that didn't match any real plan
 * naming. Anyone landing here would have concluded both that user management
 * worked and that those specific plans were a thing.
 *
 * Team management for a single account *is* real, so point there instead of
 * dead-ending.
 */
export default function UsersPage() {
  return (
    <SettingsPage title="Users" intro="Platform-wide user administration.">
      <DetailSection>
        <EmptyState
          plain
          icon={Users}
          title="User management isn't built yet"
          description="Administering users across the whole platform is on the roadmap. Inviting teammates to your own account and managing their roles already works today."
          action={
            <Button asChild>
              <Link href="/dashboard/settings/team">Go to team settings</Link>
            </Button>
          }
        />
      </DetailSection>
    </SettingsPage>
  )
}
