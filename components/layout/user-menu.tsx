"use client"

import Link from "next/link"
import { LogOut, Settings } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useNavVisibility } from "@/hooks/use-nav-visibility"
import { SETUP_LINKS } from "@/lib/nav"
import { cn } from "@/lib/utils"
import type { AuthUser } from "@/services/api"

/**
 * Setup, help and account actions behind one trigger at the foot of the
 * sidebar: things done once or looked up, so they don't compete with the six
 * daily sections. The phone shows the same list on its More screen.
 */
export function UserMenu({
  user,
  onSignOut,
  collapsed = false,
  alertCount = 0,
}: {
  user: AuthUser | null
  onSignOut: () => void
  collapsed?: boolean
  alertCount?: number
}) {
  const visible = useNavVisibility()
  const userLabel = user?.name || user?.email || ""
  const userInitials =
    userLabel
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "?"

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "focus-ring flex w-full min-w-0 items-center gap-2.5 rounded-md px-2 py-2 text-left hover:bg-sidebar-accent/60",
            collapsed && "justify-center px-0",
          )}
        >
          <Avatar className="h-8 w-8 avatar-glow shrink-0">
            <AvatarFallback className="bg-sidebar-accent text-xs font-medium text-sidebar-accent-foreground">
              {userInitials}
            </AvatarFallback>
          </Avatar>
          {!collapsed && user && (
            <div className="min-w-0">
              {user.name && <p className="truncate text-xs font-medium text-sidebar-foreground">{user.name}</p>}
              <p className="truncate text-xs text-sidebar-muted-foreground">Setup and help</p>
            </div>
          )}
          {!collapsed && <Settings aria-hidden className="ml-auto h-4 w-4 shrink-0 text-sidebar-muted-foreground" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="w-56">
        {user && (
          <>
            <DropdownMenuLabel className="font-normal">
              {user.name && <p className="truncate text-sm font-medium">{user.name}</p>}
              <p className="truncate text-xs font-normal text-muted-foreground">{user.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        )}
        {SETUP_LINKS.filter((l) => visible(l.href)).map((l) => (
          <DropdownMenuItem key={l.href} asChild>
            <Link href={l.href}>
              <l.icon className="h-4 w-4" />
              {l.label}
              {l.badge === "alerts" && alertCount > 0 && (
                <span className="ml-auto rounded-full bg-destructive px-1.5 text-xs font-semibold text-destructive-foreground">
                  {alertCount}
                </span>
              )}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={onSignOut}
          className="text-destructive focus:bg-destructive-soft focus:text-destructive"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
