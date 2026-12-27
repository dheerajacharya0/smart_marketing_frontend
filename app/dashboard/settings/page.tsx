"use client"

import { PageHeader } from "@/components/page-header"
import Link from "next/link"
import { ChevronRight, CreditCard, Lock, Rocket, User, Users } from "lucide-react"
import { InboxNotificationSettings } from "@/components/inbox-notification-settings"

/**
 * Settings.
 *
 * The tabbed version of this page was almost entirely non-functional: every
 * control was local `useState` with no backend behind it, and several actively
 * misinformed.
 *
 * - **Two-factor authentication** was a toggle that, when flipped, displayed
 *   "Two-factor authentication is enabled." There is no 2FA in this product.
 *   A user could reasonably have believed their account was protected when it
 *   was not — a false security assurance, and the reason this rewrite happened
 *   rather than a restyle.
 * - **API Settings** exposed a fabricated `sk_live_***` key with invented
 *   created/last-used dates, plus a hardcoded webhook URL and `whsec_***`
 *   secret. There is no customer-facing API or API-key concept here.
 * - **Profile** duplicated /dashboard/profile with different fake values
 *   ("Super Admin", "admin@example.com", a job title, phone and bio).
 * - **Session Management** showed an invented session ("Started: Today at
 *   10:23 AM · Chrome on Windows") and a "Sign Out All Other Sessions" button
 *   that did nothing.
 * - **Notification preferences** toggled state that was never persisted or read.
 *
 * Team management is the one real thing here, so it leads. The rest states
 * plainly that it isn't built, and routes to the flows that do work.
 */
const DOORS = [
  { href: "/dashboard/settings/team", icon: Users, title: "Team", hint: "Invite teammates and set what they can do" },
  { href: "/dashboard/settings/plan", icon: CreditCard, title: "Plan & billing", hint: "Starter, Growth or Pro, and your subscription" },
  {
    href: "/dashboard/settings/guided-launch",
    icon: Rocket,
    title: "Guided Launch",
    hint: "₹999 one-time (free during your trial), 15-day onboarding, one per business",
  },
  { href: "/dashboard/profile", icon: User, title: "Profile", hint: "Your name and email" },
  {
    href: "/forgot-password",
    icon: Lock,
    title: "Change password",
    hint: "We email you a reset link. Two-factor sign-in and session management aren't available yet",
  },
]

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <PageHeader title="Settings" />

      <ul className="divide-y divide-border-subtle border-y border-border-subtle">
        {DOORS.map((d) => (
          <li key={d.href}>
            <Link
              href={d.href}
              className="focus-ring flex min-h-16 items-center gap-4 rounded-md px-1 py-3 transition-colors duration-fast ease-out-soft hover:bg-surface-2 active:bg-surface-2"
            >
              <d.icon aria-hidden className="h-5 w-5 shrink-0 text-foreground-secondary" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{d.title}</span>
                <span className="block text-sm text-foreground-secondary">{d.hint}</span>
              </span>
              <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-foreground-secondary" />
            </Link>
          </li>
        ))}
      </ul>

      <section aria-labelledby="message-alerts">
        <h2 id="message-alerts" className="text-xl">
          When a message comes in
        </h2>
        <div className="mt-4 space-y-6">
          <InboxNotificationSettings />

          {/* Alert *delivery* genuinely isn't built, and saying so beats an
              empty section people keep checking. */}
          <p className="text-sm text-foreground-secondary">
            Alerts about your number&apos;s health are always on and appear in{" "}
            <Link href="/dashboard/notifications" className="underline underline-offset-4">
              Alerts
            </Link>
            . Getting those by email is still being built.
          </p>
        </div>
      </section>
    </div>
  )
}
