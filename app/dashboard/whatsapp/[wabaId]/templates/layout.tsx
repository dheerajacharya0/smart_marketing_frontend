"use client"

import { Suspense, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { FileText } from "lucide-react"
import { RestPane } from "@/components/detail-pane"
import { TwoPane } from "@/components/two-pane"
import { Button } from "@/components/ui/button"
import { isOpenItem } from "@/lib/two-pane-routes"
import { TemplateListLoading, TemplateSidebar } from "./template-sidebar"
import { TemplatesProvider, useTemplates } from "./templates-context"

/** Every template on the left, the open one or the editor beside it. */
export default function TemplatesLayout({ children }: { children: ReactNode }) {
  return (
    // The WABA is a query parameter, and reading those needs a Suspense boundary.
    <Suspense
      fallback={
        <TwoPane open={false} list={<TemplateListLoading />}>
          <div className="chat-thread-ground h-full" />
        </TwoPane>
      }
    >
      <TemplatesProvider>
        <Panes>{children}</Panes>
      </TemplatesProvider>
    </Suspense>
  )
}

function Panes({ children }: { children: ReactNode }) {
  const open = isOpenItem(usePathname())
  const { wabaId } = useTemplates()
  if (!wabaId) {
    return (
      <TwoPane open list={<TemplateListLoading still />}>
        <RestPane
          icon={FileText}
          title="Which account's templates?"
          description="This address doesn't say which WhatsApp Business Account to show."
        >
          <Button className="mt-6" asChild>
            <Link href="/dashboard/templates">Open your templates</Link>
          </Button>
        </RestPane>
      </TwoPane>
    )
  }
  return (
    <TwoPane open={open} list={<TemplateSidebar />}>
      {children}
    </TwoPane>
  )
}
