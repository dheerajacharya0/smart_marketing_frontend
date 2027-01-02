"use client"

import { Suspense, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { ListPane, ListSkeleton, ListTopSkeleton } from "@/components/list-pane"
import { TwoPane } from "@/components/two-pane"
import { isOpenItem } from "@/lib/two-pane-routes"
import { ContactSidebar } from "./contact-sidebar"

/** Every customer on the left, the open one beside it. */
export default function ContactsLayout({ children }: { children: ReactNode }) {
  return (
    <TwoPane
      open={isOpenItem(usePathname())}
      list={
        // The list reads the address's parameters.
        <Suspense fallback={<ListPane top={<ListTopSkeleton />}><ListSkeleton label="Loading customers" /></ListPane>}>
          <ContactSidebar />
        </Suspense>
      }
    >
      {children}
    </TwoPane>
  )
}
