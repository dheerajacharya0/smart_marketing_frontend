"use client"

import Link from "next/link"
import { FileText, Loader2, MoreVertical, Send } from "lucide-react"
import { DetailFacts, DetailHeader, DetailMissing, DetailPane, DetailSection, DetailSkeleton } from "@/components/detail-pane"
import { ListIcon } from "@/components/list-pane"
import { TemplateBubble } from "@/components/templates/template-bubble"
import { canSuggestFix } from "@/components/templates/template-fix-dialog"
import { TemplateReview } from "@/components/templates/template-review"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { templateStatus } from "@/lib/template-status"
import { cn } from "@/lib/utils"
import { exampleValues } from "@/lib/whatsapp-template"
import { useTemplates } from "../templates-context"

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase()

/** One template: the message as a customer gets it, and where Meta's review stands. */
export default function TemplatePage() {
  const { templates, failed, refetch, open, href, menu, fix, busyName } = useTemplates()

  if (!open) {
    if (!templates && !failed) return <DetailSkeleton label="Loading template…" message />
    return (
      <DetailMissing
        back={href()}
        backLabel="Back to templates"
        title="Template"
        failed={failed ? "Couldn't load this template." : null}
        onRetry={() => void refetch()}
      >
        This template was deleted, or belongs to another account.
      </DetailMissing>
    )
  }

  const parts = open.components ?? []
  const status = templateStatus(open.status)
  const busy = busyName === open.name

  return (
    <DetailPane
      header={
        <DetailHeader
          back={href()}
          backLabel="Back to templates"
          picture={<ListIcon icon={FileText} className="h-10 w-10" />}
          title={open.name}
          line={<span className={cn("font-medium", status.text)}>{status.label}</span>}
          actions={
            <>
              {open.status === "APPROVED" && (
                <Button className="h-11 shrink-0 px-3 sm:h-10 sm:px-4" asChild>
                  <Link href="/dashboard/campaigns?new=1">
                    <Send aria-hidden /> <span className="sr-only sm:not-sr-only">Use in a campaign</span>
                  </Link>
                </Button>
              )}
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="More for this template" disabled={busy}>
                    {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <MoreVertical className="h-5 w-5" />}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-48">
                  {menu(open)}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />
      }
    >
      <div className="chat-thread-ground px-4 py-6 sm:px-6">
        <div className="mx-auto flex max-w-3xl justify-end pr-2">
          <TemplateBubble
            components={parts}
            headerValues={exampleValues(parts.find((c) => c.type === "HEADER"))}
            bodyValues={exampleValues(parts.find((c) => c.type === "BODY"))}
            missing="Its words couldn't be loaded."
          />
        </div>
      </div>
      <TemplateReview template={open} onFix={canSuggestFix(open) ? () => fix(open) : undefined} />
      <DetailSection title="Details">
        <DetailFacts
          facts={[
            ["Category", open.category ? sentence(open.category) : "Not known"],
            ["Language", open.language ?? "Not known"],
          ]}
        />
      </DetailSection>
    </DetailPane>
  )
}
