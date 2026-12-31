"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { TwoPane } from "@/components/two-pane"
import { isOpenItem } from "@/lib/two-pane-routes"
import { SegmentSidebar } from "./segment-sidebar"

/** Saved groups on the left, the open one beside them. */
export default function SegmentsLayout({ children }: { children: ReactNode }) {
  return (
    <TwoPane open={isOpenItem(usePathname())} list={<SegmentSidebar />}>
      {children}
    </TwoPane>
  )
}
