"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { logout, getUserDataFromCookie, type AuthUser } from "@/services/api"
import { useAccountId } from "@/hooks/use-account-id"
import { useAccountRole } from "@/hooks/use-account-role"
import { UserMenu } from "@/components/layout/user-menu"
import {
  queryKeys,
  useAlerts,
  useFacebookAccounts,
  useUnreadTotal,
  useWhatsappPhoneNumbers,
} from "@/hooks/use-queries"
import { useNavPrefetch } from "@/hooks/use-nav-prefetch"
import { useChatSocket } from "@/hooks/use-chat-socket"
import { missedCallsKey, useMissedCallCount } from "@/hooks/use-missed-calls"
import { useNotificationSound } from "@/hooks/use-notification-sound"
import { useDesktopNotifications } from "@/hooks/use-desktop-notifications"
import { usePushResync } from "@/hooks/use-push-notifications"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useActiveNumber } from "@/hooks/use-active-number"
import { unreadForNumber } from "@/lib/unread-by-number"
import { isSilenced } from "@/lib/chat-list"
import { MessageSquare } from "lucide-react"
import { useNavVisibility } from "@/hooks/use-nav-visibility"
import { NAV_SECTIONS, isPageActive, sectionFor, type NavBadge, type NavSection } from "@/lib/nav"

function NavCount({ value, collapsed }: { value: number; collapsed: boolean }) {
  if (value <= 0) return null

  // Collapsed, the rail has no room for a number — a lit dot on the icon
  // carries the same "something is waiting" signal.
  if (collapsed) {
    return (
      <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-sidebar-primary shadow-[0_0_8px_hsl(var(--sidebar-primary)/0.8)]" />
    )
  }

  return (
    <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-sidebar-primary/12 px-1.5 font-mono text-[11px] font-medium tabular-nums text-sidebar-primary [.here_&]:bg-primary-soft [.here_&]:text-primary-emphasis">
      {value > 99 ? "99+" : value}
    </span>
  )
}

export default function UnifiedSidebar() {
  const pathname = usePathname()
  const { state, isMobile, setOpenMobile } = useSidebar()
  const collapsed = state === "collapsed" && !isMobile

  // The signed-in user. The cookie is client-only, so read it after mount to
  // keep the first render matching SSR.
  const [user, setUser] = useState<AuthUser | null>(null)
  useEffect(() => {
    setUser(getUserDataFromCookie())
  }, [])

  // Unread health alerts, from the same cache entry the notifications page
  // reads — the badge used to be a hardcoded 3 that never moved.
  const { accountId } = useAccountId()
  const { can } = useAccountRole()
  const { data: alerts } = useAlerts(accountId, can("manager"))
  const alertCount = (alerts ?? []).filter((a) => !a.acknowledged).length

  // The header names the business you are working in, not the product: with
  // team access one person can be inside someone else's account, and a fixed
  // placeholder gave no hint of which. Meta's verified business name first,
  // then the account's own name. Both queries are already cached by the
  // pages that use them.
  const { data: accounts } = useFacebookAccounts(Boolean(accountId))
  const { data: phoneNumbers } = useWhatsappPhoneNumbers(accountId)
  const currentAccount = accounts?.find((a) => a.id === accountId)
  const workspaceName =
    phoneNumbers?.find((n) => n.status === "registered" && n.verifiedName)?.verifiedName ||
    currentAccount?.name ||
    "Your workspace"
  const memberRole =
    currentAccount?.role && currentAccount.role !== "owner" ? currentAccount.role : null

  // Inbox badge. Server-computed for the signed-in user rather than summed from
  // the conversation list: the count has to respect this member's conversation
  // scope, and a restricted agent must not carry a badge for threads they can't
  // open. Refreshed on the chat socket so a new message moves it without a
  // route change; marking a thread read invalidates the same key.
  const queryClient = useQueryClient()
  // The number being worked on, like the inbox it links to; unread on the
  // other numbers is flagged in the number switcher instead.
  const { data: unread } = useUnreadTotal(accountId)
  const { active: activeNumber } = useActiveNumber()
  const unreadMessages = unreadForNumber(unread, activeNumber?.phoneNumberId)
  // Missed incoming calls since this browser last opened the Calls page.
  const { data: missedCalls } = useMissedCallCount(accountId)
  // Mounted here because the sidebar is on every dashboard route and already
  // holds the shared socket: the tone has to follow you around the product, not
  // only sound while the inbox is open.
  const { notifyFromSocketEvent } = useNotificationSound()
  // Same frame feeds both: the tone always, and a system notification only
  // while the tab is in the background.
  const { notifyFromSocketMessage } = useDesktopNotifications()
  usePushResync()
  const unreadRef = useRef(unread)
  unreadRef.current = unread
  useChatSocket(
    accountId,
    useCallback(
      (msg) => {
        if (msg.type === "message") {
          queryClient.invalidateQueries({ queryKey: queryKeys.unreadTotal(accountId ?? "") })
          // A chat this person muted or archived stays quiet, and so does a
          // reaction being taken back.
          const reaction = msg.event?.payload?.reaction
          if (reaction && !reaction.emoji) return
          if (isSilenced(unreadRef.current, msg.conversation?.id, Date.now())) return
          notifyFromSocketEvent(msg.event?.direction)
          notifyFromSocketMessage(msg.event?.direction, msg.conversation)
        }
        if (msg.type === "call" && msg.call.direction === "inbound" && msg.call.status === "missed") {
          queryClient.invalidateQueries({ queryKey: missedCallsKey(accountId ?? "") })
        }
      },
      [queryClient, accountId, notifyFromSocketEvent, notifyFromSocketMessage],
    ),
  )

  const counts: Record<NavBadge, number> = {
    unread: unreadMessages,
    alerts: alertCount,
    missedCalls: missedCalls ?? 0,
  }

  // Start the destination's first request on hover/focus. Next prefetches the
  // route's code already; this covers the half a first navigation still spent
  // waiting on data after the page mounts.
  const prefetchNav = useNavPrefetch(accountId)

  const visible = useNavVisibility()
  const current = sectionFor(pathname ?? "")

  const handleSignOut = async () => {
    await logout()
    window.location.href = "/login"
  }

  // Close the mobile drawer on navigation.
  useEffect(() => {
    setOpenMobile(false)
  }, [pathname, setOpenMobile])

  const renderItem = (section: NavSection) => {
    // An agent can't open Rules, so Automate starts at the first page they can.
    const pages = section.pages.filter((p) => visible(p.href))
    const page = pages[0]
    if (!page) return null
    const active = current?.id === section.id
    // The marker sits on the page itself; on the section only when it has no pages listed under it.
    const here = active && (collapsed || pages.length === 1)
    const badges = section.pages.filter((p) => p.badge && visible(p.href))
    const count = badges.reduce((n, p) => n + (p.badge ? counts[p.badge] : 0), 0)
    const item = { href: page.href, label: section.label, icon: section.icon, hint: page.hint, badge: badges.length > 0 }

    const link = (
      <Link
        href={item.href}
        className="relative flex w-full items-center gap-3"
        onMouseEnter={() => prefetchNav(item.href)}
        onFocus={() => prefetchNav(item.href)}
        onTouchStart={() => prefetchNav(item.href)}
      >
        <item.icon
          className={cn(
            "h-5 w-5 shrink-0 transition-colors duration-fast ease-out-soft",
            here ? "text-primary" : active ? "text-sidebar-primary" : "text-sidebar-muted-foreground",
          )}
        />
        {!collapsed && <span className="truncate">{item.label}</span>}
        {item.badge ? <NavCount value={count} collapsed={collapsed} /> : null}
      </Link>
    )

    const button = (
      <SidebarMenuButton
        asChild
        isActive={active}
        className={cn(
          "sidebar-item h-10 px-2.5 text-[0.9375rem] font-medium text-sidebar-foreground",
          here ? "here data-[active=true]:bg-background data-[active=true]:text-foreground" : "data-[active=true]:bg-transparent",
          collapsed && "justify-center px-0",
        )}
      >
        {link}
      </SidebarMenuButton>
    )

    return (
      <SidebarMenuItem key={item.href}>
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>{button}</TooltipTrigger>
            <TooltipContent side="right" className="flex flex-col gap-0.5">
              <span className="font-medium">{item.label}</span>
              {item.hint && <span className="text-xs text-muted-foreground">{item.hint}</span>}
            </TooltipContent>
          </Tooltip>
        ) : (
          button
        )}
        {/* Every page by name, so nothing has to be guessed from its section. */}
        {!collapsed && pages.length > 1 && (
          <SidebarMenuSub className="mx-0 translate-x-0 gap-0 border-l-0 px-0 pb-2 pl-8 pt-0">
            {pages.map((p) => {
              const onPage = isPageActive(pathname ?? "", p)
              return (
                <SidebarMenuSubItem key={p.href}>
                  <Link
                    href={p.href}
                    aria-current={onPage ? "page" : undefined}
                    onMouseEnter={() => prefetchNav(p.href)}
                    onFocus={() => prefetchNav(p.href)}
                    onTouchStart={() => prefetchNav(p.href)}
                    className={cn(
                      "sidebar-item focus-ring flex h-11 items-center px-2.5 text-sm md:h-8",
                      onPage ? "here" : "text-sidebar-muted-foreground",
                    )}
                  >
                    <span className="truncate">{p.label}</span>
                    {p.badge === "missedCalls" && <NavCount value={counts.missedCalls} collapsed={false} />}
                  </Link>
                </SidebarMenuSubItem>
              )
            })}
          </SidebarMenuSub>
        )}
      </SidebarMenuItem>
    )
  }

  return (
    <Sidebar collapsible="icon" className="border-r-0 group-data-[side=left]:border-r-0">
      <SidebarHeader className="gap-0 p-3">
        <Link
          href="/dashboard"
          title={`Workspace: ${workspaceName}`}
          className={cn(
            "focus-ring flex min-w-0 items-center gap-2.5 rounded-md p-1.5",
            collapsed && "justify-center",
          )}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-stage-paper text-stage-ink shadow-sm">
            <MessageSquare className="h-4 w-4" />
          </span>
          {!collapsed && (
            <span className="min-w-0">
              <span className="block truncate font-display text-base font-semibold tracking-tight text-sidebar-foreground">
                {workspaceName}
              </span>
              {memberRole && (
                <span className="block text-[0.6875rem] capitalize text-sidebar-muted-foreground">
                  Team · {memberRole}
                </span>
              )}
            </span>
          )}
        </Link>
      </SidebarHeader>

      <SidebarContent className="px-2">
        <div className="h-full overflow-y-auto custom-scrollbar">
          <div className={cn("space-y-5 pb-4", collapsed && "space-y-3")}>
            <SidebarMenu className="gap-1">{NAV_SECTIONS.map(renderItem)}</SidebarMenu>
          </div>
        </div>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border/60 p-2">
        <UserMenu user={user} onSignOut={handleSignOut} collapsed={collapsed} alertCount={alertCount} />
      </SidebarFooter>
    </Sidebar>
  )
}
