"use client"

import { PageHeader } from "@/components/page-header"
import Link from "next/link"
import { ChevronRight, LogOut } from "lucide-react"

import { useAccountId } from "@/hooks/use-account-id"
import { useAccountRole } from "@/hooks/use-account-role"
import { useAlerts } from "@/hooks/use-queries"
import { useNavVisibility } from "@/hooks/use-nav-visibility"
import { NAV_SECTIONS, SETUP_LINKS } from "@/lib/nav"
import { logout } from "@/services/api"

/** Pages the phone's bottom bar already opens. */
const ON_TAB_BAR = ["/dashboard", "/dashboard/chat", "/dashboard/campaigns"]

const ROW =
  "focus-ring flex min-h-14 w-full items-center gap-4 rounded-md px-1 py-2 text-left transition-colors duration-fast ease-out-soft hover:bg-surface-2 active:bg-surface-2"

/** Everything the phone's bottom bar has no room for, on one short screen. */
export default function MorePage() {
  const visible = useNavVisibility()
  const { accountId } = useAccountId()
  const { can } = useAccountRole()
  const { data: alerts } = useAlerts(accountId, can("manager"))
  const alertCount = (alerts ?? []).filter((a) => !a.acknowledged).length

  const sections = NAV_SECTIONS.map((s) => ({
    ...s,
    pages: s.pages.filter((p) => !ON_TAB_BAR.includes(p.href) && visible(p.href)),
  })).filter((s) => s.pages.length > 0)

  return (
    <div className="mx-auto max-w-2xl space-y-8 pb-4">
      <PageHeader title="More" />

      {sections.map((s) => (
        <section key={s.id} aria-labelledby={`more-${s.id}`}>
          <h2 id={`more-${s.id}`} className="flex items-center gap-2.5 text-lg">
            <s.icon aria-hidden className="h-5 w-5 shrink-0 text-primary-emphasis" />
            {s.label}
          </h2>
          <ul className="mt-2 divide-y divide-border-subtle border-y border-border-subtle">
            {s.pages.map((p) => (
              <li key={p.href}>
                <Link href={p.href} className={ROW}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{p.label}</span>
                    <span className="block text-sm text-foreground-secondary">{p.hint}</span>
                  </span>
                  <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-foreground-secondary" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section aria-labelledby="more-setup">
        <h2 id="more-setup" className="text-lg">
          Setup and help
        </h2>
        <ul className="mt-2 divide-y divide-border-subtle border-y border-border-subtle">
          {SETUP_LINKS.filter((l) => visible(l.href)).map((l) => (
            <li key={l.href}>
              <Link href={l.href} className={ROW}>
                <l.icon className="h-5 w-5 shrink-0 text-foreground-secondary" />
                <span className="flex-1">{l.label}</span>
                {l.badge === "alerts" && alertCount > 0 && (
                  <span className="rounded-full bg-destructive px-2 text-xs font-semibold leading-5 text-destructive-foreground">
                    {alertCount}
                  </span>
                )}
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-foreground-secondary" />
              </Link>
            </li>
          ))}
          <li>
            <button
              type="button"
              className={ROW}
              onClick={async () => {
                await logout()
                window.location.href = "/login"
              }}
            >
              <LogOut className="h-5 w-5 shrink-0 text-destructive" />
              <span className="flex-1 text-destructive">Sign out</span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  )
}
