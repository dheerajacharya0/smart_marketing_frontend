"use client"

import { useSyncExternalStore } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { DetailSection, DetailSkeleton } from "@/components/detail-pane"
import { useStillHere } from "@/hooks/use-still-here"
import { safeReturnTo } from "@/lib/return-to"
import { TemplateEditor } from "../template-editor"
import { TemplateStarters } from "../template-starters"
import { useTemplates } from "../templates-context"

const never = () => () => {}

export default function NewTemplatePage() {
  const router = useRouter()
  const stillHere = useStillHere()
  const { writing, refetch, href, hrefOf } = useTemplates()
  // Sent here from a screen that needed a template (new chat, campaign…): back
  // there once it's submitted.
  const returnTo = safeReturnTo(useSearchParams().get("returnTo"))
  const mine = writing?.target === "new" ? writing : null
  // A draft is in this browser only, which the server's first drawing can't know.
  const inBrowser = useSyncExternalStore(never, () => true, () => false)
  if (!inBrowser) return <DetailSkeleton label="Loading the editor…" plain />

  return (
    <TemplateEditor
      key={mine?.no}
      draft={mine?.draft}
      draftNo={mine?.no}
      back={returnTo ?? href()}
      backLabel={returnTo ? "Back to where you were" : "Back to templates"}
      intro={
        <DetailSection>
          {returnTo && (
            <p className="mb-3 text-sm text-foreground-secondary">
              Once you submit it, you&apos;ll go back to where you were. It can be sent as soon as Meta approves it.
            </p>
          )}
          <TemplateStarters />
        </DetailSection>
      }
      onDone={async (name, language) => {
        // In review now. The list is read again either way, so the screen that
        // sent us here already knows about this one.
        const list = refetch()
        if (!stillHere()) return
        if (returnTo) return router.push(returnTo)
        const made = (await list).data?.find((t) => t.name === name && t.language === language)
        if (stillHere()) router.push(made ? hrefOf(made) : href())
      }}
    />
  )
}
