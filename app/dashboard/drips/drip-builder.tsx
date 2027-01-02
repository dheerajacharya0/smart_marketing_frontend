"use client"

import { useMemo, useState, type ReactNode } from "react"
import { getErrorMessage } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { AlertCircle, ArrowDown, ArrowUp, Clock, Loader2, Plus, Trash2 } from "lucide-react"
import { DetailHeader, DetailPane } from "@/components/detail-pane"
import { DraftNote } from "@/components/draft-note"
import { LoadFailed } from "@/components/load-failed"
import { NoApprovedTemplates } from "@/components/no-approved-templates"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "react-hot-toast"
import {
  createDrip,
  updateDrip,
  type WhatsappTemplate,
  type Contact,
  type DripExitCondition,
  type DripSequence,
  type DripStep,
  type WhatsappContext,
} from "@/services/api"
import { TemplateCategoryBadge } from "@/components/cost-estimate"
import { useFormDraft, useKeepForm } from "@/hooks/use-form-draft"
import { useStillHere } from "@/hooks/use-still-here"
import { dripDraftId } from "@/lib/form-drafts"
import { whenLabel } from "@/lib/drip-line"
import {
  queryKeys,
  useWhatsappTemplates,
  useContactTags,
  useContactAttributeKeys,
  useContacts,
} from "@/hooks/use-queries"
import { findTemplate, templateKey, templateOfKey } from "@/lib/template-choice"
import { TemplateHeaderMediaField } from "@/components/template-header-media-field"
import { templateHeaderMediaFormat } from "@/lib/whatsapp-template"
import { ExitConditionsEditor } from "./exit-conditions-editor"
import { templateBodyText } from "@/components/whatsapp/template-params-input"
import { TemplateInputsFields } from "@/components/whatsapp/template-inputs"
import {
  fillHeaderPreview,
  fitTemplateInputs,
  templateInputPayload,
  templateInputProblems,
  templateSpec,
} from "@/lib/template-spec"
import {
  MAX_DELAY_HOURS,
  MAX_STEPS,
  cumulativeHours,
  emptyStep,
  formatDelay,
  parseDripErrorStepIndex,
  tidyExit,
} from "@/lib/drip-utils"

type DelayUnit = "hours" | "days"

function initialUnit(delayHours: number): DelayUnit {
  return delayHours >= 24 && delayHours % 24 === 0 ? "days" : "hours"
}

/** A step's saved values, sized to its template. */
function stepInputs(spec: ReturnType<typeof templateSpec>, step: DripStep) {
  return fitTemplateInputs(spec, {
    bodyParameters: step.templateParameters,
    headerText: step.headerText,
    buttonParameters: step.buttonParameters,
  })
}

interface Form {
  name: string
  description: string
  isActive: boolean
  triggerType: DripSequence["triggerType"]
  triggerTag: string
  steps: DripStep[]
  exitConditions: DripExitCondition[]
}

interface Props {
  context: WhatsappContext
  drip?: DripSequence | null
}

function formOf(drip: DripSequence | null | undefined): Form {
  return {
    name: drip?.name || "",
    description: drip?.description || "",
    isActive: drip?.isActive ?? true,
    triggerType: drip?.triggerType || "manual",
    triggerTag: drip?.triggerTag || "",
    steps: drip?.steps?.length ? drip.steps : [emptyStep(0)],
    exitConditions: drip?.exitConditions ?? [],
  }
}

export function DripBuilder(props: Props) {
  const [discarded, setDiscarded] = useState(0)
  return <Builder key={discarded} {...props} onDiscarded={() => setDiscarded((n) => n + 1)} />
}

function Builder({ context, drip, onDiscarded }: Props & { onDiscarded: () => void }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const stillHere = useStillHere()
  const isEdit = !!drip

  const [base] = useState(() => formOf(drip))
  const kept = useFormDraft(dripDraftId(context.phoneNumberId, drip?.id), base)
  const [first] = useState(() => kept.saved ?? base)
  const [name, setName] = useState(first.name)
  const [description, setDescription] = useState(first.description)
  const [isActive, setIsActive] = useState(first.isActive)
  const [triggerType, setTriggerType] = useState(first.triggerType)
  const [triggerTag, setTriggerTag] = useState(first.triggerTag)
  const [steps, setSteps] = useState(first.steps)
  const [units, setUnits] = useState<DelayUnit[]>(first.steps.map((s) => initialUnit(s.delayHours)))
  const [exitConditions, setExitConditions] = useState(first.exitConditions)
  const form: Form = { name, description, isActive, triggerType, triggerTag, steps, exitConditions }
  useKeepForm(kept, form)
  const [isSaving, setIsSaving] = useState(false)
  const [serverError, setServerError] = useState<{ index: number | null; message: string } | null>(null)

  // The four vocabulary reads behind the pickers. Every builder in the product
  // asks for the same four, so going through the shared hooks means one fetch
  // per account rather than one per builder opened.
  const { data: templatesData, isLoading: templatesLoading, isError, refetch: reloadTemplates } = useWhatsappTemplates(
    context.accountId,
    context.wabaId,
  )
  const templatesFailed = isError && !templatesData
  const templates: WhatsappTemplate[] = useMemo(
    () => (Array.isArray(templatesData) ? templatesData.filter((t) => t.status === "APPROVED") : []),
    [templatesData],
  )

  const { data: tagsData } = useContactTags(context.accountId)
  const knownTags: string[] = useMemo(
    () => (Array.isArray(tagsData) ? tagsData.map((t) => t.tag) : []),
    [tagsData],
  )

  const { data: attributeKeysData } = useContactAttributeKeys(context.accountId)
  const { data: contactSample } = useContacts(context.accountId, { limit: 100 })

  // The endpoint is the real answer; the sample is a fallback for when it isn't
  // available, and merging them is derived rather than stored — the old version
  // wrote both into one state and depended on which resolved second.
  const attributeKeys: string[] = useMemo(() => {
    const keys = new Set<string>(Array.isArray(attributeKeysData) ? attributeKeysData : [])
    const items: Contact[] = Array.isArray(contactSample?.items) ? contactSample.items : []
    for (const c of items) {
      Object.keys(c.attributes || {}).forEach((k) => keys.add(k))
    }
    return [...keys].sort()
  }, [attributeKeysData, contactSample])

  const templateOf = (step: DripStep) => findTemplate(templates, step.templateName, step.templateLanguage)

  const patchStep = (index: number, patch: Partial<DripStep>) => {
    setServerError(null)
    setSteps((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)))
  }

  const setDelay = (index: number, rawValue: string, unit: DelayUnit) => {
    const n = Math.max(0, Math.floor(Number(rawValue) || 0))
    const hours = unit === "days" ? n * 24 : n
    patchStep(index, { delayHours: Math.min(hours, MAX_DELAY_HOURS) })
  }

  const setUnit = (index: number, unit: DelayUnit) => {
    setUnits((prev) => prev.map((u, i) => (i === index ? unit : u)))
  }

  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir
    if (target < 0 || target >= steps.length) return
    setServerError(null)
    setSteps((prev) => {
      const next = [...prev]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
    setUnits((prev) => {
      const next = [...prev]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  const addStep = () => {
    if (steps.length >= MAX_STEPS) return
    setSteps((prev) => [...prev, emptyStep(24)])
    setUnits((prev) => [...prev, "days"])
  }

  const removeStep = (index: number) => {
    setServerError(null)
    setSteps((prev) => prev.filter((_, i) => i !== index))
    setUnits((prev) => prev.filter((_, i) => i !== index))
  }

  const stepError = (index: number): string | null => {
    if (serverError?.index === index) return serverError.message
    const step = steps[index]
    if (!step.templateName) return "Pick a template"
    if (step.delayHours < 0 || step.delayHours > MAX_DELAY_HOURS) return "The wait can be 90 days at most"
    const tpl = templateOf(step)
    if (!tpl) return null
    // Header variable, body variables (numbered or named), URL buttons and a
    // media header, checked the way the server checks them on save.
    const spec = templateSpec(tpl)
    return templateInputProblems(spec, stepInputs(spec, step), step.headerMedia)[0] ?? null
  }

  const errors = steps.map((_, i) => stepError(i))
  const flowIssues: string[] = []
  if (!name.trim()) flowIssues.push("Give the follow-up a name")
  if (triggerType === "tag" && !triggerTag.trim()) flowIssues.push("Pick a trigger label")
  if (exitConditions.some((c) => "tag" in c && !c.tag.trim())) flowIssues.push("Pick the label that stops it")
  if (steps.length < 1) flowIssues.push("Add at least one step")
  const canSave = flowIssues.length === 0 && errors.every((e) => !e)

  const handleSave = async () => {
    if (!canSave) return
    setIsSaving(true)
    setServerError(null)
    try {
      // Only send templateParameters when the template actually has variables
      const cleanedSteps: DripStep[] = steps.map((s) => {
        const tpl = templateOf(s)
        // Not read yet, or no longer approved: what it takes isn't known, so nothing is left out.
        if (!tpl) return s
        const language = s.templateLanguage || tpl.language || "en_US"
        const headerFormat = templateHeaderMediaFormat(tpl)
        const spec = templateSpec(tpl)
        return {
          delayHours: s.delayHours,
          templateName: s.templateName,
          templateLanguage: language,
          // Only what the template takes: a value left from a previous
          // template choice would be refused.
          ...templateInputPayload(spec, stepInputs(spec, s)),
          // Dropped when the chosen template has no media header — a stale one
          // left over from a previous template choice would be rejected.
          ...(headerFormat && s.headerMedia ? { headerMedia: s.headerMedia } : {}),
        }
      })
      const payload = {
        accountId: context.accountId,
        phoneNumberId: context.phoneNumberId,
        wabaId: context.wabaId,
        name: name.trim(),
        // Sent when empty too, or one that was cleared would stay.
        description: description.trim(),
        triggerType,
        ...(triggerType === "tag" ? { triggerTag: triggerTag.trim().toLowerCase() } : {}),
        isActive,
        steps: cleanedSteps,
        exitConditions: exitConditions.map(tidyExit),
      }
      const saved = isEdit && drip ? await updateDrip(drip.id, payload) : await createDrip(payload)
      toast.success(isEdit ? "Follow-up updated" : "Follow-up created")
      kept.forget(form)
      // Read anew when it opens, not shown as it was before.
      queryClient.removeQueries({ queryKey: queryKeys.drip(context.accountId, saved.id) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.drips(context.accountId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.entitlementUsage(context.accountId) })
      if (stillHere()) router.push(`/dashboard/drips/${saved.id}`)
    } catch (err) {
      // Only now: once it is saved, the button stays off until the next page is there.
      setIsSaving(false)
      const message = getErrorMessage(err) || "Failed to save this follow-up"
      const index = parseDripErrorStepIndex(message)
      if (index != null) setServerError({ index, message })
      else toastActionError(err, "Failed to save this follow-up")
    }
  }

  return (
    <DetailPane
      header={
        <DetailHeader
          alone
          back={drip ? `/dashboard/drips/${drip.id}` : "/dashboard/drips"}
          backLabel={drip ? "Back to the follow-up" : "Back to follow-ups"}
          title={isEdit ? "Edit follow-up" : "New follow-up"}
          line={context.displayPhoneNumber || undefined}
          actions={
            <Button className="h-11 shrink-0 sm:h-10" onClick={handleSave} disabled={!canSave || isSaving}>
              {isSaving && <Loader2 className="animate-spin" />}
              {isEdit ? "Save changes" : "Create follow-up"}
            </Button>
          }
        />
      }
    >
      {kept.saved && (
        <DraftNote
          outdated={isEdit && kept.outdated}
          onDiscard={() => {
            kept.discard()
            onDiscarded()
          }}
        />
      )}
      <div className="grid items-start gap-2 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="min-w-0 space-y-2">
          <Block>
            <div className="space-y-4">
              <div className="grid gap-2">
                <Label htmlFor="drip-name">Name</Label>
                <Input id="drip-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder="Welcome series" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="drip-desc">Description (optional)</Label>
                <Input id="drip-desc" maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
                <span className="text-base">On</span>
                <Switch aria-label="On" checked={isActive} onCheckedChange={setIsActive} />
              </label>
            </div>
          </Block>

          <Block title="Who joins">
          <RadioGroup value={triggerType} onValueChange={(v) => setTriggerType(v as "manual" | "tag")}>
            <div className="flex min-h-11 items-start gap-2 py-1">
              <RadioGroupItem value="manual" id="trigger-manual" className="mt-1" />
              <Label htmlFor="trigger-manual" className="flex-1 cursor-pointer">
                You add them
                <span className="block text-xs font-normal text-muted-foreground">
                  From here, or from your customers.
                </span>
              </Label>
            </div>
            <div className="flex items-start gap-2 min-h-11 py-1">
              <RadioGroupItem value="tag" id="trigger-tag" className="mt-1" />
              <div className="flex-1">
                <Label htmlFor="trigger-tag" className="cursor-pointer">
                  When a label is added
                </Label>
                <p className="text-xs text-muted-foreground mb-2">
                  Opted-in people join the moment they get this label.
                </p>
                {/* Typed, with the contacts' tags as suggestions: a tag no
                    contact has yet (one AI tags will add, say) must be
                    choosable too, and so must a saved tag nobody has any more. */}
                {triggerType === "tag" && (
                  <>
                    <Input
                      id="trigger-tag-name"
                      value={triggerTag}
                      maxLength={100}
                      // Trimmed on save: trimming each keystroke made a tag with a
                      // space ("hot lead") impossible to type.
                      onChange={(e) => setTriggerTag(e.target.value.toLowerCase())}
                      placeholder="label name"
                      aria-label="Trigger label"
                      list="drip-known-tags"
                      className="h-11 w-full sm:h-9"
                    />
                    <datalist id="drip-known-tags">
                      {knownTags.map((t) => (
                        <option key={t} value={t} />
                      ))}
                    </datalist>
                  </>
                )}
              </div>
            </div>
          </RadioGroup>
          </Block>

          <Block title="Stops sooner">
            <ExitConditionsEditor conditions={exitConditions} onChange={setExitConditions} knownTags={knownTags} />
          </Block>
        </div>

        <Block
          title="Messages"
          hint={`Sent in order, each after its wait. Every message is charged for every person who gets it, and a marketing template costs more than a utility one. ${MAX_STEPS} at most.`}
        >
          <div className="space-y-4">
          {/* Every step sends a template, so with none approved the sequence
              can't be built — say how to fix that once, above the steps. */}
          {templatesFailed && <LoadFailed message="Couldn't load your templates." onRetry={() => void reloadTemplates()} />}
          {!templatesLoading && !templatesFailed && templates.length === 0 && (
            <NoApprovedTemplates
              templates={Array.isArray(templatesData) ? templatesData : []}
              returnTo={isEdit && drip ? `/dashboard/drips/${drip.id}/edit` : "/dashboard/drips/new"}
            />
          )}
          {steps.map((step, i) => {
            const cum = cumulativeHours(steps, i)
            const tpl = templateOf(step)
            const err = errors[i]
            const unit = units[i] || "hours"
            const displayDelay = unit === "days" ? Math.round(step.delayHours / 24) : step.delayHours
            return (
              <div key={i} className="space-y-3 border-t border-border-subtle pt-4 first:border-t-0 first:pt-0">
                    <div className="flex items-center justify-between">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                        <h3 className="text-base font-medium">Message {i + 1}</h3>
                        <span className="text-sm text-foreground-secondary">{whenLabel(cum)}</span>
                        {/* The one thing that separates a cheap step from an
                            expensive one, shown where the step is chosen. */}
                        <TemplateCategoryBadge category={tpl?.category} className="text-[10px]" />
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-11 w-9 sm:h-9" aria-label={`Move message ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon" className="h-11 w-9 sm:h-9"
                          aria-label={`Move message ${i + 1} down`}
                          disabled={i === steps.length - 1}
                          onClick={() => move(i, 1)}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove message ${i + 1}`}
                          disabled={steps.length === 1}
                          className="h-11 w-9 text-destructive hover:text-destructive sm:h-9"
                          onClick={() => removeStep(i)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    {/* Delay */}
                    <div className="flex flex-wrap items-center gap-2">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm text-muted-foreground">
                        {i === 0 ? "After they join, wait" : "After the message before, wait"}
                      </span>
                      <Input
                        type="number"
                        min={0}
                        value={displayDelay}
                        onChange={(e) => setDelay(i, e.target.value, unit)}
                        className="h-8 w-20"
                        aria-label={`Wait before message ${i + 1}`}
                      />
                      <Select
                        value={unit}
                        onValueChange={(v) => {
                          const nextUnit = v as DelayUnit
                          setUnit(i, nextUnit)
                          // keep the same absolute delay, just re-express it
                          setDelay(i, String(nextUnit === "days" ? step.delayHours / 24 : step.delayHours), nextUnit)
                        }}
                      >
                        <SelectTrigger className="h-8 w-24" aria-label="Hours or days">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="hours">hours</SelectItem>
                          <SelectItem value="days">days</SelectItem>
                        </SelectContent>
                      </Select>
                      <span className="text-xs text-muted-foreground">
                        ({formatDelay(step.delayHours)})
                      </span>
                    </div>

                    {/* Template */}
                    <div className="grid grid-cols-1 gap-1.5">
                      <Label className="text-xs">Template</Label>
                      <Select
                        value={tpl ? templateKey(tpl) : ""}
                        onValueChange={(key) => {
                          const t = templateOfKey(templates, key)
                          if (!t) return
                          patchStep(i, {
                            templateName: t.name,
                            templateLanguage: t.language || "en_US",
                            templateParameters: [],
                            headerText: undefined,
                            buttonParameters: undefined,
                            headerMedia: undefined,
                          })
                        }}
                      >
                        <SelectTrigger className="h-11 sm:h-9" aria-label={`Template for message ${i + 1}`}>
                          <SelectValue placeholder={templatesLoading ? "Loading templates…" : "Select a template"} />
                        </SelectTrigger>
                        <SelectContent>
                          {templates.length === 0 && !templatesLoading ? (
                            <div className="px-2 py-1.5 text-xs text-muted-foreground">
                              {templatesFailed ? "Couldn't load your templates." : "No approved templates yet, create one first."}
                            </div>
                          ) : (
                            templates.map((t) => (
                              <SelectItem key={templateKey(t)} value={templateKey(t)}>
                                {t.name} ({t.language})
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                      {!tpl && step.templateName && Array.isArray(templatesData) && (
                        <p className="break-words text-xs text-destructive">
                          &quot;{step.templateName}&quot; isn&apos;t an approved template any more, so this message can&apos;t go out. Pick another one.
                        </p>
                      )}
                      {tpl && (
                        <div className="space-y-1 break-words rounded bg-muted/50 p-2 text-xs text-muted-foreground">
                          {/* The header line too: a variable there is otherwise
                              invisible here, and the step can't send without it. */}
                          {fillHeaderPreview(tpl, "") && (
                            <p className="font-semibold whitespace-pre-wrap">{fillHeaderPreview(tpl, "")}</p>
                          )}
                          <p className="whitespace-pre-wrap">{templateBodyText(tpl) || "(no body text)"}</p>
                        </div>
                      )}
                    </div>

                    {/* Media header, when this step's template was approved with one */}
                    {tpl && templateHeaderMediaFormat(tpl) && (
                      <TemplateHeaderMediaField
                        key={templateKey(tpl)}
                        format={templateHeaderMediaFormat(tpl)!}
                        value={step.headerMedia}
                        onChange={(headerMedia) => patchStep(i, { headerMedia })}
                        accountId={context.accountId}
                        phoneNumberId={context.phoneNumberId}
                        // A drip resolves tokens at send time, per enrollment.
                        allowTokens
                      />
                    )}

                    {/* Parameters */}
                    {tpl && (() => {
                      const spec = templateSpec(tpl)
                      return (
                        <TemplateInputsFields
                          spec={spec}
                          values={stepInputs(spec, step)}
                          onChange={(v) =>
                            patchStep(i, {
                              templateParameters: v.bodyParameters,
                              headerText: v.headerText,
                              buttonParameters: v.buttonParameters,
                            })
                          }
                          attributeKeys={attributeKeys}
                          idPrefix={`step-${i}`}
                        />
                      )
                    })()}

                    {err && (
                      <p className="text-xs text-destructive flex items-center gap-1">
                        <AlertCircle className="h-3 w-3" /> {err}
                      </p>
                    )}
              </div>
            )
          })}

          <Button variant="outline" className="h-11 sm:h-9" disabled={steps.length >= MAX_STEPS} onClick={addStep}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Add message
          </Button>

          {flowIssues.length > 0 && (
            <ul className="space-y-1 pt-2">
              {flowIssues.map((issue, i) => (
                <li key={i} className="text-sm text-destructive flex items-center gap-1">
                  <AlertCircle className="h-3.5 w-3.5" /> {issue}
                </li>
              ))}
            </ul>
          )}
          {serverError && serverError.index == null && (
            <p className="text-sm text-destructive">{serverError.message}</p>
          )}
          </div>
        </Block>
      </div>
    </DetailPane>
  )
}

/** As `DetailSection`, as wide as its column. */
function Block({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 bg-card px-4 py-4 sm:px-6">
      {title && <h2 className="mb-3 text-base font-medium leading-snug">{title}</h2>}
      {hint && <p className="-mt-2 mb-4 text-sm text-muted-foreground">{hint}</p>}
      {children}
    </section>
  )
}
