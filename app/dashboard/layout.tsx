"use client"

import type React from "react"

import { useState, useEffect, useRef } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useIsMobile } from "@/hooks/use-mobile"
import { useScrollRestoration } from "@/hooks/use-scroll-restoration"
import { cn } from "@/lib/utils"
import { isAuthenticated } from "@/services/api"
import UnifiedSidebar from "@/components/unified-sidebar"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { CallCenter } from "@/components/calls/call-center"
import { PendingInvitesBanner } from "@/components/team/pending-invites-banner"
import { WabaPermissionBanner } from "@/components/waba-permission-banner"
import { CommandPaletteProvider } from "@/components/command-palette"
import { TopBar } from "@/components/layout/top-bar"
import { SectionTabs } from "@/components/layout/section-tabs"
import { MobileTabBar, showsMobileTabBar } from "@/components/layout/mobile-tab-bar"
import { AccessGate } from "@/components/access-gate"
import { useActiveNumber, useNumberEpoch } from "@/hooks/use-active-number"
import { routeAfterNumberSwitch } from "@/lib/number-switch-route"
import { SettingsShell } from "@/components/settings/settings-shell"
import { isSettings, isSheet, isTwoPane } from "@/lib/two-pane-routes"

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const isMobile = useIsMobile()
  const [isSidebarOpen, setIsSidebarOpen] = useState(!isMobile)
  const pathname = usePathname()
  // Two-pane pages (a list, and what is open beside it) take the full pane and
  // scroll inside it, so they skip the padded container the others use.
  const isFullBleed = isTwoPane(pathname)
  const sheet = isSheet(pathname)
  // Switching the active number re-mounts the page (see use-active-number),
  // so everything on it reads the new number. Followed across tabs here, once.
  useActiveNumber({ followOtherTabs: true })
  const numberEpoch = useNumberEpoch()
  const router = useRouter()
  // `main` below is the actual scroll container (not `window`), and it never
  // remounts between sibling dashboard routes — so the browser's native
  // scroll restoration, which only tracks `window`, never restores it.
  const mainRef = useRef<HTMLElement>(null)
  useScrollRestoration(mainRef)

  // A page holding the previous number's id in its URL would re-mount onto
  // that same id; send it to a page that resolves the new one instead. Keyed
  // on the epoch alone: it is 0 until the first switch, so plain navigation
  // never triggers this.
  useEffect(() => {
    if (numberEpoch === 0) return
    const next = routeAfterNumberSwitch(window.location.pathname)
    if (next) router.replace(next)
  }, [numberEpoch, router])

  // Second line only. `middleware.ts` is the real gate for /dashboard/*: an
  // unauthenticated request is redirected at the edge and never reaches this
  // component, so what's left for the client is the case where the session
  // marker expires or is cleared mid-visit.
  //
  // It deliberately no longer withholds the tree behind a state flag. That
  // pattern server-rendered every dashboard route as empty and made the entire
  // area depend on one effect flipping one boolean — and in a production build
  // `requireAuth()` optimised away to `undefined`, so the flag never flipped
  // and every page rendered blank, with no error and no redirect to explain it.
  // A guard that can fail closed over the whole product is worse than the flash
  // of content it was added to prevent.
  useEffect(() => {
    if (!isAuthenticated()) {
      window.location.href = "/login"
    }
  }, [])

  // Update sidebar state when screen size changes
  useEffect(() => {
    setIsSidebarOpen(!isMobile)
  }, [isMobile])

  return (
    <SidebarProvider defaultOpen={!isMobile} open={isSidebarOpen} onOpenChange={setIsSidebarOpen}>
      <CommandPaletteProvider>
        {/* `dvh`, not `svh`: the shell has to track the browser's current
            viewport, or when iOS Safari collapses its toolbar the page ends
            short of the screen and a blank strip shows underneath. */}
        <div className="relative z-10 flex h-dvh w-full overflow-hidden bg-[var(--frame)]">
          <UnifiedSidebar />
          <SidebarInset className="min-w-0 bg-transparent">
            <div className="flex h-full flex-col overflow-hidden">
              {/* An open chat has its own header and way back; a phone has no
                  room for two. */}
              <TopBar className={showsMobileTabBar(pathname) ? undefined : "hidden md:block"} />
              <SectionTabs />
              {/* A flex column so a full-bleed child gets a definite height to
                  fill: a banner like PendingInvitesBanner takes what it needs
                  and the page takes the rest, instead of the page assuming the
                  whole viewport and overflowing by the banner's height. */}
              <main
                ref={mainRef}
                className={cn(
                  // The light sheet, in front of the frame.
                  "flex min-h-0 flex-1 flex-col bg-background rounded-t-xl",
                  isFullBleed ? "overflow-hidden" : "overflow-auto",
                  sheet && "bg-muted",
                )}
              >
                <PendingInvitesBanner />
                <WabaPermissionBanner />
                {isFullBleed ? (
                  <div className="min-h-0 flex-1">
                    {isSettings(pathname) ? (
                      // Outside the gate: a page this person can't open still has the list beside it.
                      <SettingsShell>
                        <AccessGate key={numberEpoch}>{children}</AccessGate>
                      </SettingsShell>
                    ) : (
                      <AccessGate key={numberEpoch}>{children}</AccessGate>
                    )}
                  </div>
                ) : sheet ? (
                  <div className="wa-look">
                    <AccessGate key={numberEpoch}>{children}</AccessGate>
                  </div>
                ) : (
                  // What a title band measures its width against. Inside the scroller, not on it: a scroller's own
                  // width counts its scrollbar, which made every tall page scroll sideways.
                  <div className="[container-type:inline-size]">
                    <div className="isolate mx-auto w-full max-w-[1400px] px-4 pb-8 pt-3 sm:px-6 lg:px-8 lg:pb-12 lg:pt-5">
                      <AccessGate key={numberEpoch}>{children}</AccessGate>
                    </div>
                  </div>
                )}
              </main>
              {/* In flow under `main`, not `position: fixed` — iOS 26 Safari
                  leaves fixed-bottom elements stranded above the screen edge
                  when its toolbar collapses. */}
              <MobileTabBar />
            </div>
          </SidebarInset>
        </div>

        {/* Incoming WhatsApp calls ring on every dashboard page. */}
        <CallCenter />
      </CommandPaletteProvider>
    </SidebarProvider>
  )
}
