"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { TwoPane } from "@/components/two-pane"
import { isOpenItem } from "@/lib/two-pane-routes"
import { RuleSidebar } from "./rule-sidebar"

/** Every rule on the left, in the order they are tried, the open one beside them. */
export default function RulesLayout({ children }: { children: ReactNode }) {
  return (
    <TwoPane open={isOpenItem(usePathname())} list={<RuleSidebar />}>
      {children}
    </TwoPane>
  )
}
