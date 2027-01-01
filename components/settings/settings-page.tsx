import type { ReactNode } from "react"
import { DetailHeader, DetailPane } from "@/components/detail-pane"
import { AccountNeeded } from "./account-needed"

/** One page of Settings, opened beside the list of them. */
export function SettingsPage({
  title,
  intro,
  actions,
  back,
  needsAccount,
  children,
}: {
  title: string
  /** What the page is for, said before its first section. */
  intro?: ReactNode
  actions?: ReactNode
  /** For a page opened from another one: where its way back leads, shown at every width. */
  back?: { href: string; label: string }
  /** It is about the connected account, so a failed look-up of that account is the whole answer. */
  needsAccount?: boolean
  children: ReactNode
}) {
  return (
    <DetailPane
      header={
        <DetailHeader
          back={back?.href ?? "/dashboard/settings"}
          backLabel={back?.label ?? "Back to settings"}
          alone={!!back}
          title={title}
          actions={actions}
        />
      }
    >
      {intro && (
        <div className="bg-card px-4 pt-4 sm:px-6 [&+*]:!mt-0 [&+:empty+*]:!mt-0">
          <p className="mx-auto max-w-3xl text-sm text-foreground-secondary">{intro}</p>
        </div>
      )}
      {needsAccount ? <AccountNeeded>{children}</AccountNeeded> : children}
    </DetailPane>
  )
}
