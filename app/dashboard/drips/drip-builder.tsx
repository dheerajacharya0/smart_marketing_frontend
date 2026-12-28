"use client"

import { useMemo, useState } from "react"
import { getErrorMessage } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import { useRouter } from "next/navigation"
import { AlertCircle, ArrowLeft, ArrowDown, ArrowUp, Clock, Loader2, Plus, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { NoApprovedTemplates } from "@/components/no-approved-templates"
import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
import {
  useWhatsappTemplates,
  useContactTags,
  useContactAttributeKeys,
  useContacts,
} from "@/hooks/use-queries"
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
  dayLabel,
  emptyStep,
  formatDelay,
  parseDripErrorStepIndex,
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

export function DripBuilder({ context, drip }: { context: WhatsappContext; drip?: DripSequence | null }) {
  const router = useRouter()
  const isEdit = !!drip

  const [name, setName] = useState(drip?.name || "")
  const [description, setDescription] = useState(drip?.description || "")
  const [isActive, setIsActive] = useState(drip?.isActive ?? true)
  const [triggerType, setTriggerType] = useState<"manual" | "tag">(drip?.triggerType || "manual")
  const [triggerTag, setTriggerTag] = useState(drip?.triggerTag || "")
  const [steps, setSteps] = useState<DripStep[]>(drip?.steps?.length ? drip.steps : [emptyStep(0)])
  const [units, setUnits] = useState<DelayUnit[]>(
    (drip?.steps?.length ? drip.steps : [emptyStep(0)]).map((s) => initialUnit(s.delayHours))
  )

  const [exitConditions, setExitConditions] = useState<DripExitCondition[]>(
    drip?.exitConditions ?? []
  )
  const [isSaving, setIsSaving] = useState(false)
  const [serverError, setServerError] = useState<{ index: number | null; message: string } | null>(null)

  // The four vocabulary reads behind the pickers. Every builder in the product
  // asks for the same four, so going through the shared hooks means one fetch
  // per account rather than one per builder opened.
  const { data: templatesData, isLoading: templatesLoading } = useWhatsappTemplates(
    context.accountId,
    context.wabaId,
  )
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

  const templateByName = useMemo(() => new Map(templates.map((t) => [t.name, t])), [templates])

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
    if (step.delayHours < 0 || step.delayHours > MAX_DELAY_HOURS) return "Delay must be 0–2160 hours (90 days)"
    const tpl = templateByName.get(step.templateName)
    if (!tpl) return null
    // Header variable, body variables (numbered or named), URL buttons and a
    // media header, checked the way the server checks them on save.
    const spec = templateSpec(tpl)
    return templateInputProblems(spec, stepInputs(spec, step), step.headerMedia)[0] ?? null
  }

  const errors = steps.map((_, i) => stepError(i))
  const flowIssues: string[] = []
  if (!name.trim()) flowIssues.push("Sequence name is required")
  if (triggerType === "tag" && !triggerTag.trim()) flowIssues.push("Pick a trigger label")
  if (steps.length < 1) flowIssues.push("Add at least one step")
  const canSave = flowIssues.length === 0 && errors.every((e) => !e)

  const handleSave = async () => {
    if (!canSave) return
    setIsSaving(true)
    setServerError(null)
    try {
      // Only send templateParameters when the template actually has variables
      const cleanedSteps: DripStep[] = steps.map((s) => {
        const tpl = templateByName.get(s.templateName)
        const language = s.templateLanguage || tpl?.language || "en_US"
        const headerFormat = tpl ? templateHeaderMediaFormat(tpl) : null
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
        description: description.trim() || undefined,
        triggerType,
        ...(triggerType === "tag" ? { triggerTag: triggerTag.trim().toLowerCase() } : {}),
        isActive,
        steps: cleanedSteps,
        exitConditions,
      }
      if (isEdit && drip) {
        await updateDrip(drip.id, payload)
        toast.success("Sequence updated")
      } else {
        await createDrip(payload)
        toast.success("Sequence created")
      }
      router.push("/dashboard/drips")
    } catch (err) {
      const message = getErrorMessage(err) || "Failed to save sequence"
      const index = parseDripErrorStepIndex(message)
      if (index != null) setServerError({ index, message })
      else toastActionError(err, "Failed to save sequence")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Button variant="ghost" size="sm" onClick={() => router.push("/dashboard/drips")}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to sequences
        </Button>
        <PageHeader
          title={isEdit ? "Edit follow-up" : "New follow-up"}
          actions={
          <Button onClick={handleSave} disabled={!canSave || isSaving}>
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {isEdit ? "Save changes" : "Create follow-up"}
          </Button>
          }
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="drip-name">Name</Label>
            <Input id="drip-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Welcome series" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="drip-desc">Description (optional)</Label>
            <Input id="drip-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label>Phone number</Label>
            <Input value={context.displayPhoneNumber || context.phoneNumberId} disabled />
          </div>
          <div className="flex items-center justify-between rounded-md border p-3">
            <Label>Active</Label>
            <Switch checked={isActive} onCheckedChange={setIsActive} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Trigger</CardTitle>
          <CardDescription>How contacts get enrolled into this sequence.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <RadioGroup value={triggerType} onValueChange={(v) => setTriggerType(v as "manual" | "tag")}>
            <div className="flex items-center gap-2 rounded-md border p-3">
              <RadioGroupItem value="manual" id="trigger-manual" />
              <Label htmlFor="trigger-manual" className="flex-1 cursor-pointer">
                Enroll manually
                <span className="block text-xs font-normal text-muted-foreground">
                  You add contacts yourself from the sequence or a contact list.
                </span>
              </Label>
            </div>
            <div className="flex items-start gap-2 rounded-md border p-3">
              <RadioGroupItem value="tag" id="trigger-tag" className="mt-1" />
              <div className="flex-1">
                <Label htmlFor="trigger-tag" className="cursor-pointer">
                  When a label is added
                </Label>
                <p className="text-xs text-muted-foreground mb-2">
                  Opted-in contacts are auto-enrolled the moment this label is added to them.
                </p>
                {/* Typed, with the contacts' tags as suggestions: a tag no
                    contact has yet (one AI tags will add, say) must be
                    choosable too, and so must a saved tag nobody has any more. */}
                {triggerType === "tag" && (
                  <>
                    <Input
                      id="trigger-tag-name"
                      value={triggerTag}
                      // Trimmed on save: trimming each keystroke made a tag with a
                      // space ("hot lead") impossible to type.
                      onChange={(e) => setTriggerTag(e.target.value.toLowerCase())}
                      placeholder="label name"
                      aria-label="Trigger label"
                      list="drip-known-tags"
                      className="h-8 w-56"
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
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Stop conditions</CardTitle>
          <CardDescription>
            What ends someone&apos;s enrollment before the last step.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ExitConditionsEditor
            conditions={exitConditions}
            onChange={setExitConditions}
            knownTags={knownTags}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Steps</CardTitle>
              <CardDescription>
                Messages are sent in order, each after its delay. Every step is charged separately
                for every enrolled contact, and a marketing template costs more than a utility one.
              </CardDescription>
            </div>
            <Badge variant="outline">
              {steps.length}/{MAX_STEPS} steps
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* Every step sends a template, so with none approved the sequence
              can't be built — say how to fix that once, above the steps. */}
          {!templatesLoading && templates.length === 0 && (
            <NoApprovedTemplates
              templates={Array.isArray(templatesData) ? templatesData : []}
              returnTo={isEdit && drip ? `/dashboard/drips/${drip.id}/edit` : "/dashboard/drips/new"}
            />
          )}
          {steps.map((step, i) => {
            const cum = cumulativeHours(steps, i)
            const tpl = templateByName.get(step.templateName)
            const err = errors[i]
            const unit = units[i] || "hours"
            const displayDelay = unit === "days" ? Math.round(step.delayHours / 24) : step.delayHours
            return (
              <div key={i} className="flex gap-3">
                {/* Timeline rail */}
                <div className="flex flex-col items-center pt-3 w-16 shrink-0">
                  <Badge variant="secondary" className="text-xs whitespace-nowrap">
                    {dayLabel(cum)}
                  </Badge>
                  {i < steps.length - 1 && <div className="flex-1 w-px bg-border mt-1" />}
                </div>

                <Card className={`flex-1 ${err ? "border-destructive/50" : ""}`}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">Step {i + 1}</span>
                        {/* The one thing that separates a cheap step from an
                            expensive one, shown where the step is chosen. */}
                        <TemplateCategoryBadge category={tpl?.category} className="text-[10px]" />
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={i === steps.length - 1}
                          onClick={() => move(i, 1)}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={steps.length === 1}
                          className="text-destructive hover:text-destructive"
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
                        {i === 0 ? "After enrollment, wait" : "After previous step, wait"}
                      </span>
                      <Input
                        type="number"
                        min={0}
                        value={displayDelay}
                        onChange={(e) => setDelay(i, e.target.value, unit)}
                        className="h-8 w-20"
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
                        <SelectTrigger className="h-8 w-24">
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
                    <div className="grid gap-1.5">
                      <Label className="text-xs">Template</Label>
                      <Select
                        value={step.templateName}
                        onValueChange={(nameVal) => {
                          const t = templateByName.get(nameVal)
                          patchStep(i, {
                            templateName: nameVal,
                            templateLanguage: t?.language || "en_US",
                            templateParameters: [],
                            headerText: undefined,
                            buttonParameters: undefined,
                          })
                        }}
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue placeholder={templatesLoading ? "Loading templates…" : "Select a template"} />
                        </SelectTrigger>
                        <SelectContent>
                          {templates.length === 0 && !templatesLoading ? (
                            <div className="px-2 py-1.5 text-xs text-muted-foreground">
                              No approved templates yet, create one first.
                            </div>
                          ) : (
                            templates.map((t) => (
                              <SelectItem key={t.name} value={t.name}>
                                {t.name} ({t.language})
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                      {tpl && (
                        <div className="space-y-1 rounded bg-muted/50 p-2 text-xs text-muted-foreground">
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
                  </CardContent>
                </Card>
              </div>
            )
          })}

          <Button variant="outline" size="sm" disabled={steps.length >= MAX_STEPS} onClick={addStep}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Add step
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
        </CardContent>
      </Card>
    </div>
  )
}
