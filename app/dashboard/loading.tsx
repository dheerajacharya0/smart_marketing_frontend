"use client"

import { usePathname } from "next/navigation"
import { DetailSkeleton, RestSkeleton } from "@/components/detail-pane"
import { HomeSkeleton } from "@/components/home/home-skeleton"
import { ListPane, ListSkeleton, ListTopSkeleton } from "@/components/list-pane"
import { SheetSkeleton } from "@/components/sheet-page"
import { TwoPane } from "@/components/two-pane"
import { isOpenItem, isSettings, isSheet, isTwoPane } from "@/lib/two-pane-routes"

/** Covers Home, and every section whose own frame is still on its way: each in the shape it is about to take. */
export default function Loading() {
  const pathname = usePathname()
  if (isSettings(pathname)) return <DetailSkeleton label="Loading" plain />
  if (isSheet(pathname)) return <SheetSkeleton />
  if (!isTwoPane(pathname)) return null
  if (/^\/dashboard\/?$/.test(pathname)) return <HomeSkeleton />
  return (
    <TwoPane
      open={isOpenItem(pathname)}
      list={
        <ListPane top={<ListTopSkeleton />}>
          <ListSkeleton label="Loading" />
        </ListPane>
      }
    >
      {isOpenItem(pathname) ? <DetailSkeleton label="Loading" /> : <RestSkeleton />}
    </TwoPane>
  )
}
