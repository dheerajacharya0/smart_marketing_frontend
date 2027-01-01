"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { TwoPane } from "@/components/two-pane"
import { isOpenItem, isWideItem } from "@/lib/two-pane-routes"
import { FlowSidebar } from "./flow-sidebar"

/** Every chatbot on the left, the open one beside them. The builder's canvas takes the whole width. */
export default function FlowsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  return (
    <TwoPane open={isOpenItem(pathname)} wide={isWideItem(pathname)} list={<FlowSidebar />}>
      {children}
    </TwoPane>
  )
}
