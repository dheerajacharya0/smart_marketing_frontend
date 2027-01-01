import Link from "next/link"
import { DetailSection } from "@/components/detail-pane"
import { InboxNotificationSettings } from "@/components/inbox-notification-settings"
import { SettingsPage } from "@/components/settings/settings-page"

export default function MessageAlertsPage() {
  return (
    <SettingsPage title="New messages">
      <DetailSection title="When a message comes in">
        <InboxNotificationSettings />
      </DetailSection>
      <DetailSection title="Your number's health">
        {/* Email delivery isn't built, and saying so beats an empty section people keep checking. */}
        <p className="text-sm text-foreground-secondary">
          Alerts about your number&apos;s health are always on and appear in{" "}
          <Link href="/dashboard/notifications" className="underline underline-offset-4">
            Alerts
          </Link>
          . Getting those by email is still being built.
        </p>
      </DetailSection>
    </SettingsPage>
  )
}
