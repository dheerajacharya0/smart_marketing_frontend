"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { TwoPane } from "@/components/two-pane"
import { isOpenItem, isWideItem } from "@/lib/two-pane-routes"
import { DripSidebar } from "./drip-sidebar"

/** Every follow-up series on the left, the open one beside them. The builder takes the whole width. */
export default function DripsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  return (
    <TwoPane open={isOpenItem(pathname)} wide={isWideItem(pathname)} list={<DripSidebar />}>
      {children}
    </TwoPane>
  )
}
