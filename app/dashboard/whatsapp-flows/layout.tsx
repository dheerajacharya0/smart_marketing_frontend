"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { TwoPane } from "@/components/two-pane"
import { isOpenItem } from "@/lib/two-pane-routes"
import { FormSidebar } from "./form-sidebar"

/** Every form on the left, the open one beside them. */
export default function FormsLayout({ children }: { children: ReactNode }) {
  return (
    <TwoPane open={isOpenItem(usePathname())} list={<FormSidebar />}>
      {children}
    </TwoPane>
  )
}
