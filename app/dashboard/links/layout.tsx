"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { TwoPane } from "@/components/two-pane"
import { isOpenItem } from "@/lib/two-pane-routes"
import { LinkSidebar } from "./link-sidebar"

/** Every link on the left, the open one or the link maker beside them. */
export default function LinksLayout({ children }: { children: ReactNode }) {
  return (
    <TwoPane open={isOpenItem(usePathname())} list={<LinkSidebar />}>
      {children}
    </TwoPane>
  )
}
