"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { DetailMissing, DetailSkeleton } from "@/components/detail-pane"
import { useStillHere } from "@/hooks/use-still-here"
import { canEditTemplate, templateKey, templateStatus } from "@/lib/template-status"
import type { WhatsappTemplate } from "@/services/api"
import { TemplateEditor } from "../../template-editor"
import { useTemplates } from "../../templates-context"

export default function EditTemplatePage() {
  const { templates, failed, refetch, open, href } = useTemplates()
  if (open) return <Editing key={templateKey(open)} template={open} />
  if (!templates && !failed) return <DetailSkeleton label="Loading template…" plain />
  return (
    <DetailMissing
      back={href()}
      backLabel="Back to templates"
      title="Edit template"
      failed={failed ? "Couldn't load this template." : null}
      onRetry={() => void refetch()}
    >
      This template was deleted, or belongs to another account.
    </DetailMissing>
  )
}

function Editing({ template }: { template: WhatsappTemplate }) {
  const router = useRouter()
  const stillHere = useStillHere()
  const { writing, refetch, hrefOf } = useTemplates()
  // As it was when opened: a review ending meanwhile must not throw the edit away.
  const [allowed] = useState(() => canEditTemplate(template))
  // The AI's fix, chosen to be looked over before it goes to Meta.
  const fixed = writing?.target === templateKey(template) ? writing : null

  if (!allowed) {
    return (
      <DetailMissing back={hrefOf(template)} backLabel="Back to the template" title={`Edit ${template.name}`}>
        Meta takes changes to approved and rejected templates only. This one is{" "}
        {templateStatus(template.status).label.toLowerCase()}.
      </DetailMissing>
    )
  }
  return (
    <TemplateEditor
      key={fixed?.no}
      editing={template}
      draft={fixed?.draft}
      draftNo={fixed?.no}
      back={hrefOf(template)}
      backLabel="Back to the template"
      onDone={() => {
        void refetch()
        if (stillHere()) router.push(hrefOf(template))
      }}
    />
  )
}
