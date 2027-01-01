"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { ChatAvatar } from "@/components/chat/chat-row"
import { Skeleton } from "@/components/ui/skeleton"
import { DetailSection } from "@/components/detail-pane"
import { SettingsPage } from "@/components/settings/settings-page"
import { getUserDataFromCookie, type AuthUser } from "@/services/api"

/**
 * Profile.
 *
 * This page previously rendered a hardcoded "John Doe / john@example.com /
 * Super Admin" to every signed-in user, a "Company: Acme Inc" field, and a
 * **Subscription Details card with a fake saved card ("Visa ending in 4242"),
 * a Premium plan, a billing address and a next-billing date** — the same
 * fabricated billing content that was already deleted once with the mock
 * `/dashboard/subscription` page. The product now bills flat Starter/Growth/Pro
 * plans (see /dashboard/settings) with Meta billed direct for messages; the
 * old wallet balance card was removed outright (not demoted to "legacy") —
 * every balance on it was test money from the pre-launch period, never real,
 * so there was nothing worth preserving as a read-only record.
 *
 * `AuthUser` also has no `role` field (see its docstring in services/api.ts), so
 * the "Super Admin" badge was reading `undefined` and rendering a constant.
 *
 * Everything shown now comes from the real session. The edit/password/
 * notification forms were removed rather than left inert: there is no
 * profile-update or change-password endpoint in `services/api.ts`, so their
 * Save buttons never did anything.
 */
export default function ProfilePage() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [mounted, setMounted] = useState(false)

  // The cookie is client-only; read after mount so the first render matches SSR.
  useEffect(() => {
    setUser(getUserDataFromCookie())
    setMounted(true)
  }, [])

  return (
    <SettingsPage title="Profile">
      <DetailSection>
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          {!mounted ? (
            <>
              <Skeleton className="h-24 w-24 rounded-full" />
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-4 w-40" />
            </>
          ) : (
            <>
              <ChatAvatar name={user?.name || user?.email || "?"} className="h-24 w-24 [&>*]:text-2xl" />
              <div>
                {user?.name && <h2 className="break-words text-xl font-medium">{user.name}</h2>}
                <p className="break-all text-sm text-foreground-secondary">{user?.email ?? "Not signed in"}</p>
              </div>
            </>
          )}
        </div>
      </DetailSection>

      <DetailSection title="Password">
        <p className="text-sm text-foreground-secondary">
          To change it, we email you a secure one-time link. Editing your name or email here, two-factor sign-in and
          session management aren&apos;t available yet.
        </p>
        <Button asChild variant="outline" className="mt-4 h-11 sm:h-10">
          <Link href="/forgot-password">Send a reset link</Link>
        </Button>
      </DetailSection>
    </SettingsPage>
  )
}
