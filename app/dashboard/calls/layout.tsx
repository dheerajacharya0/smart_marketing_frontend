"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { TwoPane } from "@/components/two-pane"
import { isOpenItem } from "@/lib/two-pane-routes"
import { CallSidebar } from "./call-sidebar"

/** The call log on the left, the open call beside it. */
export default function CallsLayout({ children }: { children: ReactNode }) {
  return (
    <TwoPane open={isOpenItem(usePathname())} list={<CallSidebar />}>
      {children}
    </TwoPane>
  )
}
