"use client"

import { Suspense, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { ListPane, ListSkeleton, ListTopSkeleton } from "@/components/list-pane"
import { TwoPane } from "@/components/two-pane"
import { CampaignSidebar } from "./campaign-sidebar"

/** Every campaign on the left, the open one beside it. */
export default function CampaignsLayout({ children }: { children: ReactNode }) {
  return (
    <TwoPane
      open={usePathname() !== "/dashboard/campaigns"}
      list={
        // The list reads the address's parameters.
        <Suspense fallback={<ListPane top={<ListTopSkeleton />}><ListSkeleton label="Loading campaigns" /></ListPane>}>
          <CampaignSidebar />
        </Suspense>
      }
    >
      {children}
    </TwoPane>
  )
}
