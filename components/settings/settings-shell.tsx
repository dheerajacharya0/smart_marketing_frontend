"use client"

import { useEffect, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { BellRing, Lock, LogOut } from "lucide-react"
import { ChatAvatar } from "@/components/chat/chat-row"
import { ListIcon, ListPane, ListRow } from "@/components/list-pane"
import { TwoPane } from "@/components/two-pane"
import { useAccountId } from "@/hooks/use-account-id"
import { useAccountRole } from "@/hooks/use-account-role"
import { useNavVisibility } from "@/hooks/use-nav-visibility"
import { useAlerts } from "@/hooks/use-queries"
import { SETUP_LINKS, type SetupLink } from "@/lib/nav"
import { isOpenItem } from "@/lib/two-pane-routes"
import { getUserDataFromCookie, logout, type AuthUser } from "@/services/api"

/** The menu's own list, where "Settings" itself gives way to what only Settings has. */
const ROWS: SetupLink[] = SETUP_LINKS.filter((l) => l.href !== "/dashboard/profile").flatMap((l) =>
  l.href === "/dashboard/settings"
    ? [
      { href: "/dashboard/settings/messages", label: "New messages", hint: "Sound, pop-ups and phone notifications", icon: BellRing },
      { href: "/forgot-password", label: "Change password", hint: "We email you a reset link", icon: Lock },
    ]
    : [l],
)

/** The glossary is one of the guides. */
const isOn = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`) || (href === "/dashboard/docs" && pathname.startsWith("/dashboard/glossary"))

/** Settings as WhatsApp lays it out: you on top, everything you can set up, and the open one beside it. */
export function SettingsShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? ""
  return (
    <TwoPane open={isOpenItem(pathname)} list={<SettingsList pathname={pathname} />}>
      {children}
    </TwoPane>
  )
}

function SettingsList({ pathname }: { pathname: string }) {
  const visible = useNavVisibility()
  const { accountId } = useAccountId()
  const { can } = useAccountRole()
  const { data: alerts } = useAlerts(accountId, can("manager"))
  const unread = (alerts ?? []).filter((a) => !a.acknowledged).length
  // Read after mount: the server has no session cookie to render from.
  const [user, setUser] = useState<AuthUser | null>(null)
  useEffect(() => setUser(getUserDataFromCookie()), [])
  const name = user?.name || user?.email || "Your profile"

  return (
    <ListPane top={<h1 className="px-4 pb-2 pt-4 text-xl font-medium">Settings</h1>}>
      <ul aria-label="Settings">
        <ListRow
          href="/dashboard/profile"
          active={isOn(pathname, "/dashboard/profile")}
          picture={<ChatAvatar name={name} className="h-12 w-12" />}
          title={name}
          line={<span className="truncate">{user?.name ? user.email : "Your name and email"}</span>}
        />
        {ROWS.filter((l) => visible(l.href)).map((l) => (
          <ListRow
            key={l.href}
            href={l.href}
            active={isOn(pathname, l.href)}
            picture={<ListIcon icon={l.icon} />}
            title={l.label}
            line={<span className="truncate">{l.hint}</span>}
            aside={
              l.badge === "alerts" && unread > 0 ? (
                <span className="rounded-full bg-destructive px-1.5 text-xs font-semibold text-destructive-foreground">
                  {unread}
                  <span className="sr-only"> unread</span>
                </span>
              ) : undefined
            }
          />
        ))}
      </ul>
      <button
        type="button"
        className="focus-ring flex min-h-16 w-full items-center gap-3 px-3 text-left text-base text-destructive hover:bg-accent"
        onClick={async () => {
          await logout()
          window.location.href = "/login"
        }}
      >
        <span className="flex w-12 justify-center">
          <LogOut aria-hidden className="h-5 w-5" />
        </span>
        Sign out
      </button>
    </ListPane>
  )
}
