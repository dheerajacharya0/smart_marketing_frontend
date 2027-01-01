"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ConversationChargeNote } from "@/components/cost-estimate"
import { LoadFailed } from "@/components/load-failed"
import { NoApprovedTemplates } from "@/components/no-approved-templates"
import { TemplateHeaderMediaField } from "@/components/template-header-media-field"
import { TemplateInputsFields } from "@/components/whatsapp/template-inputs"
import { templateKey, templateOfKey } from "@/lib/template-choice"
import { templateSpec } from "@/lib/template-spec"
import { templateActionInputs } from "@/lib/automation-rules"
import type { TemplateActionFields as TemplateFields, WhatsappTemplate } from "@/services/api"

/**
 * Picking a template and filling its values: the "Send a template" action,
 * and the template a text reply falls back to outside the 24-hour window.
 */
export function TemplateActionFields({
  value,
  onChange,
  templates,
  allTemplates,
  onReloadTemplates,
  accountId,
  phoneNumberId,
  attributeKeys,
  idPrefix,
}: {
  value: TemplateFields
  onChange: (value: TemplateFields) => void
  templates: WhatsappTemplate[]
  /** Every status, for the empty state's review/rejected counts; null while loading. */
  allTemplates?: WhatsappTemplate[] | null
  /** Set when the templates could not be loaded. */
  onReloadTemplates?: () => void
  accountId: string | null
  phoneNumberId: string | null
  attributeKeys: string[]
  idPrefix: string
}) {
  // The template already saved on the rule stays as it is.
  if (onReloadTemplates) return <LoadFailed message="Couldn't load your templates." onRetry={onReloadTemplates} />
  if (allTemplates && templates.length === 0) {
    return <NoApprovedTemplates templates={allTemplates} returnTo="/dashboard/automation" />
  }

  const template = templates.find(
    (t) => t.name === value.templateName && (!value.templateLanguage || t.language === value.templateLanguage)
  )
  const spec = template ? templateSpec(template) : null

  return (
    <>
      <Select
        value={template ? templateKey(template) : ""}
        onValueChange={(key) => {
          const picked = templateOfKey(templates, key)
          if (!picked) return
          // Values belong to the template they were typed for; a new
          // template starts empty rather than inheriting them.
          onChange({ templateName: picked.name, templateLanguage: picked.language ?? "" })
        }}
      >
        <SelectTrigger aria-label="Template">
          <SelectValue placeholder={allTemplates ? "Pick a template" : "Loading templates…"} />
        </SelectTrigger>
        <SelectContent>
          {templates.map((t) => (
            <SelectItem key={templateKey(t)} value={templateKey(t)}>
              {t.name} ({t.language})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!template && value.templateName && allTemplates && (
        <p className="break-words text-xs text-destructive">
          &quot;{value.templateName}&quot; isn&apos;t an approved template any more, so it can&apos;t go out. Pick another one.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Approved templates only. They&apos;re the only thing that can be sent outside the 24-hour window.
      </p>
      {/* Whether this costs anything depends on the trigger, not the rule: a
          reply to an incoming message lands inside an open window, while a
          tag change or a no-reply timer does not. */}
      {value.templateName && <ConversationChargeNote category={template?.category} />}
      {template && spec && (
        <>
          {spec.header.kind === "media" && (
            <TemplateHeaderMediaField
              key={templateKey(template)}
              format={spec.header.format}
              value={value.headerMedia}
              onChange={(headerMedia) => onChange({ ...value, headerMedia })}
              accountId={accountId}
              phoneNumberId={phoneNumberId}
              // Automation renders tokens per contact before sending.
              allowTokens
            />
          )}
          <TemplateInputsFields
            spec={spec}
            values={templateActionInputs(spec, value)}
            onChange={(v) =>
              onChange({
                ...value,
                parameters: v.bodyParameters.length ? v.bodyParameters : undefined,
                headerText: v.headerText || undefined,
                buttonParameters: v.buttonParameters.length ? v.buttonParameters : undefined,
              })
            }
            attributeKeys={attributeKeys}
            idPrefix={idPrefix}
          />
        </>
      )}
    </>
  )
}
