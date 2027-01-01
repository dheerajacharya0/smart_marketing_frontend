"use client"

import { swallow } from "@/lib/observability"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { getErrorMessage, getErrorStatus } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import { FileUp, Loader2, Plus, Reply, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { MetaHealthBanner } from "@/components/meta-health-banner"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { TemplateHeaderMediaField } from "@/components/template-header-media-field"
import { templateHeaderMediaFormat } from "@/lib/whatsapp-template"
import {
  EMPTY_TEMPLATE_INPUTS,
  fillBodyPreview,
  fillHeaderPreview,
  fitTemplateInputs,
  templateInputPayload,
  templateInputProblems,
  templateNeedsNoInputs,
  templateSpec,
  type TemplateInputValues,
} from "@/lib/template-spec"
import { TemplateInputsFields } from "@/components/whatsapp/template-inputs"
import { starterSegmentName, type CampaignStarter } from "@/lib/campaign-starters"
import { MAX_CAMPAIGN_LABELS, suggestCampaignLabel } from "@/lib/campaign-labels"
import {
  baseTagSelector,
  describeTagAudience,
  EMPTY_TAG_AUDIENCE,
  fromRules,
  toSelector,
  type TagAudience,
} from "@/lib/audience-tags"
import { TagAudiencePicker } from "@/components/campaigns/tag-audience-picker"
import { TagChipsEditor } from "@/components/contacts/tag-chips-editor"
import { CsvImportDialog, type ImportSummary } from "@/app/dashboard/contacts/csv-import-dialog"
import {
  addDays,
  buildRunTimes,
  checkPlan,
  describeWeekdays,
  localDateString,
  MAX_SERIES_RUNS,
  WEEKDAYS,
} from "@/lib/campaign-schedule"
import {
  FOLLOW_UP_FILTER_LABELS,
  FOLLOW_UP_FILTER_ORDER,
  type CampaignPrefill,
} from "@/lib/campaign-prefill"
import { findTemplate, templateKey, templateOfKey } from "@/lib/template-choice"
import { CostEstimate, useCostEstimate } from "@/components/cost-estimate"
import { LoadFailed } from "@/components/load-failed"
import { NoApprovedTemplates } from "@/components/no-approved-templates"
import { addFallback, attributesWithoutFallback, coverageLabel, resolveTokens } from "@/lib/message-tokens"
import { toast } from "react-hot-toast"
import {
  listWhatsappTemplates,
  listContacts,
  listContactTags,
  getContactAttributeKeys,
  listSegments,
  createCampaign,
  createCampaignSeries,
  previewCampaignAudience,
  type Campaign,
  type Contact,
  type ContactTag,
  type FollowUpFilter,
  type Segment,
  type SegmentRules,
  type TemplateHeaderMedia,
  type WhatsappContext,
  type WhatsappTemplate,
} from "@/services/api"

/**
 * Three steps, one question each: what to send, who gets it (and how they are
 * labelled), and when. It used to be five, with the name, the parameters and
 * the labels each on a screen of their own — every extra Next is a place where
 * someone who broadcasts daily gives up.
 */
const STEPS = ["Message", "Audience & labels", "Review & send"] as const

type AudienceMode = "all" | "tag" | "segment" | "followUp"

/** What the API takes as "who": at most one key set; none means everyone. */
type AudienceSelector = {
  audienceTag?: string
  segmentId?: string
  audienceRules?: SegmentRules
  followUpCampaignId?: string
  followUpFilter?: FollowUpFilter
}

/** Wait this long after the last change before re-counting the audience. */
const COUNT_DEBOUNCE_MS = 250

function templateBody(template: WhatsappTemplate): string {
  const body = (template?.components || []).find((c) => c.type === "BODY")
  return body?.text || ""
}

/** "promo_offer · 1 Oct": what an unnamed campaign is called. */
function defaultCampaignName(templateName: string, now: Date = new Date()): string {
  if (!templateName) return ""
  return `${templateName} · ${now.getDate()} ${now.toLocaleString("en", { month: "short" })}`
}

const DIALOG_TITLE: Record<CampaignPrefill["kind"] | "new", string> = {
  new: "New campaign",
  duplicate: "Duplicate campaign",
  followUp: "Follow-up campaign",
}

export function NewCampaignDialog({
  open,
  onOpenChange,
  context,
  onCreated,
  initialSegmentId,
  starter,
  prefill,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  context: WhatsappContext
  /** The campaign that was created; undefined for a repeating broadcast. */
  onCreated: (campaign?: Campaign) => void
  // Pre-select a segment audience ("Create campaign from this segment")
  initialSegmentId?: string
  /** Goal-shaped starting point from the campaigns page starter library. */
  starter?: CampaignStarter
  /** Opens filled in from an earlier campaign: "Duplicate" or "Follow up". */
  prefill?: CampaignPrefill
}) {
  const [step, setStep] = useState(0)

  // Step 1 — message
  const [name, setName] = useState("")
  const [templates, setTemplates] = useState<WhatsappTemplate[]>([])
  // Every status, for the "in review / rejected" counts when none is approved.
  const [allTemplates, setAllTemplates] = useState<WhatsappTemplate[]>([])
  const [templatesLoading, setTemplatesLoading] = useState(false)
  const [templatesFailed, setTemplatesFailed] = useState(false)
  const [segmentsFailed, setSegmentsFailed] = useState(false)
  const [tagsFailed, setTagsFailed] = useState(false)
  const [templateName, setTemplateName] = useState("")
  const [templateLanguage, setTemplateLanguage] = useState("")
  // Every value the template takes: header variable, body variables, the
  // endings of variable URL buttons. See lib/template-spec.ts.
  const [inputs, setInputs] = useState<TemplateInputValues>(EMPTY_TEMPLATE_INPUTS)
  const paramValues = inputs.bodyParameters
  const [headerMedia, setHeaderMedia] = useState<TemplateHeaderMedia | undefined>(undefined)
  const [sampleContact, setSampleContact] = useState<Contact | null>(null)
  const [attributeKeys, setAttributeKeys] = useState<string[]>([])
  // Parameters from a prefill, held until the template's variable count is
  // known. Applied earlier, the resize effect below would trim them to zero
  // while the template list is still loading.
  const pendingParams = useRef<Partial<TemplateInputValues> | null>(null)

  // Step 2 — audience and labels
  const [audienceMode, setAudienceMode] = useState<AudienceMode>("all")
  const [tagAudience, setTagAudience] = useState<TagAudience>(EMPTY_TAG_AUDIENCE)
  const [segmentId, setSegmentId] = useState("")
  const [segments, setSegments] = useState<Segment[]>([])
  const [followUp, setFollowUp] = useState<{
    campaignId: string
    campaignName: string
    filter: FollowUpFilter
  } | null>(null)
  const [audienceCount, setAudienceCount] = useState<number | null>(null)
  const [audienceLoading, setAudienceLoading] = useState(false)
  const [knownTags, setKnownTags] = useState<ContactTag[]>([])
  // Tags carried by the people the starting tags pick — the "narrow it down" list.
  const [breakdown, setBreakdown] = useState<{ tag: string; count: number }[] | null>(null)
  const [breakdownTotal, setBreakdownTotal] = useState<number | null>(null)
  const [breakdownLoading, setBreakdownLoading] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  // Contacts in the audience with no value for a column the message uses.
  const [missingAttributes, setMissingAttributes] = useState<Record<string, number>>({})
  const [unreachableCount, setUnreachableCount] = useState(0)
  // People in the audience an earlier campaign already sent this template to.
  const [receivedCount, setReceivedCount] = useState(0)
  // The audience with those people in it, whichever way the box is ticked.
  const [everyoneCount, setEveryoneCount] = useState(0)
  // Null until the user decides; see skipReceived.
  const [skipPick, setSkipPick] = useState<boolean | null>(null)
  const [fallbackDrafts, setFallbackDrafts] = useState<Record<string, string>>({})
  // `labelsTouched` stops the suggested label from coming back after the user
  // removed it, when they step back and forward again.
  const [labels, setLabels] = useState<string[]>([])
  const [labelsTouched, setLabelsTouched] = useState(false)

  // Step 3 — review and send
  const [scheduleMode, setScheduleMode] = useState<"now" | "later" | "repeat">("now")
  const [scheduledLocal, setScheduledLocal] = useState("")
  // Repeat: which days, at what time, between which dates — a week, every day,
  // by default. The browser turns this into exact send times (its own zone,
  // so 10:00 stays 10:00 across a clock change) and the server stores those.
  const [repeatWeekdays, setRepeatWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6])
  const [repeatTime, setRepeatTime] = useState("10:00")
  const [repeatStart, setRepeatStart] = useState(() => localDateString())
  const [repeatEnd, setRepeatEnd] = useState(() => addDays(localDateString(), 6))
  const [trackLinks, setTrackLinks] = useState(false)
  const [autoRetry, setAutoRetry] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const selectedTemplate = findTemplate(templates, templateName, templateLanguage) || null
  const bodyText = selectedTemplate ? templateBody(selectedTemplate) : ""
  // What the template needs filled in. Replaces a count of {{1}}..{{N}} in the
  // body, which missed header variables, named variables and URL buttons, so
  // the wizard asked for nothing and Meta refused every message (b1ecb08a).
  const spec = useMemo(() => templateSpec(selectedTemplate), [selectedTemplate])
  // Null unless the template was approved with an image/video/document header.
  const headerFormat = selectedTemplate ? templateHeaderMediaFormat(selectedTemplate) : null
  // A template with nothing to fill in says the same thing every time, so a
  // second copy is a mistake more often than not. One with variables or its own
  // image may carry a new offer, and a follow-up picks its people on purpose:
  // there it is only pointed out.
  const alwaysTheSame = !!selectedTemplate && templateNeedsNoInputs(spec) && !headerFormat
  const skipReceived = skipPick ?? (alwaysTheSame && audienceMode !== "followUp")
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  // A repeating broadcast names each send "<name> · <day>" itself, so its
  // default name carries no date of its own.
  const effectiveName =
    name.trim() || (scheduleMode === "repeat" ? templateName : defaultCampaignName(templateName))
  const repeatRuns = useMemo(
    () =>
      buildRunTimes({ startDate: repeatStart, endDate: repeatEnd, time: repeatTime, weekdays: repeatWeekdays }),
    [repeatStart, repeatEnd, repeatTime, repeatWeekdays]
  )
  const repeatError = scheduleMode === "repeat" ? checkPlan(repeatRuns) : null
  const formatRun = (d: Date) =>
    d.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
  const repeatSummary =
    repeatRuns.length > 0
      ? `${describeWeekdays(repeatWeekdays)} at ${repeatTime}, ${repeatRuns[0].toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${repeatRuns[repeatRuns.length - 1].toLocaleDateString(undefined, { day: "numeric", month: "short" })} (${repeatRuns.length} send${repeatRuns.length === 1 ? "" : "s"})`
      : "No sends"
  // A prefilled template that is no longer approved can't be sent; say so
  // rather than showing an empty picker with no explanation.
  const templateMissing = !templatesLoading && !!templateName && !selectedTemplate

  const reset = () => {
    setStep(0)
    setName("")
    setTemplateName("")
    setTemplateLanguage("")
    setInputs(EMPTY_TEMPLATE_INPUTS)
    pendingParams.current = null
    setHeaderMedia(undefined)
    setAudienceMode("all")
    setTagAudience(EMPTY_TAG_AUDIENCE)
    setSegmentId("")
    setFollowUp(null)
    setAudienceCount(null)
    setBreakdown(null)
    setBreakdownTotal(null)
    setMissingAttributes({})
    setUnreachableCount(0)
    setReceivedCount(0)
    setSkipPick(null)
    setFallbackDrafts({})
    setLabels([])
    setLabelsTouched(false)
    setScheduleMode("now")
    setScheduledLocal("")
    setRepeatWeekdays([0, 1, 2, 3, 4, 5, 6])
    setRepeatTime("10:00")
    setRepeatStart(localDateString())
    setRepeatEnd(addDays(localDateString(), 6))
    setTrackLinks(false)
    setAutoRetry(false)
    setCreateError(null)
  }

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next)
    if (!next) reset()
  }

  // Fill the form from an earlier campaign. Runs once per opening.
  useEffect(() => {
    if (!open || !prefill) return
    setName(prefill.name)
    setTemplateName(prefill.templateName)
    setTemplateLanguage(prefill.templateLanguage ?? "")
    pendingParams.current = {
      bodyParameters: prefill.templateParameters,
      headerText: prefill.headerText,
      buttonParameters: prefill.buttonParameters,
    }
    setHeaderMedia(prefill.headerMedia)
    setTrackLinks(prefill.trackLinks)
    setAutoRetry(prefill.autoRetryMarketingLimit ?? false)
    const a = prefill.audience
    if (a.mode === "tag") setTagAudience({ ...EMPTY_TAG_AUDIENCE, include: [a.tag] })
    if (a.mode === "tagRules") {
      // Only the wizard writes tag rules, so they read back; if they somehow
      // don't, the picker opens empty rather than silently meaning "everyone".
      setTagAudience(fromRules(a.rules) ?? EMPTY_TAG_AUDIENCE)
    }
    setAudienceMode(a.mode === "tagRules" ? "tag" : a.mode)
    if (a.mode === "segment") setSegmentId(a.segmentId)
    if (a.mode === "followUp") {
      setFollowUp({ campaignId: a.campaignId, campaignName: a.campaignName, filter: a.filter })
    }
    if (prefill.labels) {
      setLabels(prefill.labels)
      setLabelsTouched(true)
    }
  }, [open, prefill])

  // Complete tag list, server-side and ordered by usage. Picking an audience
  // tag from a 50-contact sample meant the tag you wanted was missing exactly
  // when the account was big enough for tagging to be worth doing.
  // A sheet uploaded from the audience step brings new columns; they have to
  // show up in "Insert token" when the user goes back to the message.
  const loadAttributeKeys = () =>
    getContactAttributeKeys(context.accountId)
      .then((keys) => {
        if (Array.isArray(keys)) setAttributeKeys((prev) => [...new Set([...prev, ...keys])].sort())
      })
      .catch(swallow("app/dashboard/campaigns/new-campaign-dialog.tsx"))

  const reloadSegments = useCallback(() => {
    listSegments(context.accountId)
      .then((res) => {
        setSegments(Array.isArray(res) ? res : [])
        setSegmentsFailed(false)
      })
      .catch(swallow("app/dashboard/campaigns/new-campaign-dialog.tsx"))
  }, [context.accountId])

  const loadTemplates = () => {
    setTemplatesLoading(true)
    setTemplatesFailed(false)
    listWhatsappTemplates(context.accountId, context.wabaId)
      .then((res) => {
        const all = Array.isArray(res) ? res : []
        setAllTemplates(all)
        setTemplates(all.filter((t) => t.status === "APPROVED"))
      })
      .catch((err) => {
        setTemplatesFailed(true)
        toast.error(getErrorMessage(err) || "Failed to load templates")
      })
      .finally(() => setTemplatesLoading(false))
  }

  const loadTags = () =>
    listContactTags(context.accountId)
      .then((tags) => {
        if (Array.isArray(tags)) setKnownTags(tags)
        setTagsFailed(false)
      })
      .catch((err) => {
        setTagsFailed(true)
        swallow("app/dashboard/campaigns/new-campaign-dialog.tsx")(err)
      })

  // Load approved templates + a sample of contacts (for tokens, known tags,
  // and the live preview) when the wizard opens.
  useEffect(() => {
    if (!open) return
    loadTemplates()

    setSegmentsFailed(false)
    listSegments(context.accountId)
      .then((res) => {
        const loaded = Array.isArray(res) ? res : []
        setSegments(loaded)
        // A starter names the audience it wants; segments carry no record of
        // which starter built them, so it is matched by name. A miss is normal
        // — the segment may simply not exist yet — and the audience step offers
        // to build it rather than silently falling back to everyone.
        const wanted = starter ? starterSegmentName(starter) : undefined
        if (wanted) {
          const match = loaded.find((s) => s.name === wanted)
          if (match) {
            setAudienceMode("segment")
            setSegmentId(match.id)
          }
        }
      })
      .catch((err) => {
        setSegmentsFailed(true)
        toast.error(getErrorMessage(err) || "Failed to load segments")
      })
    if (starter) setName(starter.name)
    if (initialSegmentId) {
      setAudienceMode("segment")
      setSegmentId(initialSegmentId)
    }

    loadAttributeKeys()
    loadTags()
    listContacts(context.accountId, { limit: 50 })
      .then((res) => {
        const items: Contact[] = Array.isArray(res.items) ? res.items : []
        setSampleContact(items[0] || null)
        const keys = new Set<string>()
        for (const c of items) {
          Object.keys(c.attributes || {}).forEach((k) => keys.add(k))
        }
        // Merge sample-derived keys as a fallback if the endpoint is unavailable.
        setAttributeKeys((prev) => [...new Set([...prev, ...keys])].sort())
      })
      .catch(() => {
        // tokens/preview degrade gracefully without contacts
      })
    // loadTags only closes over context.accountId, which is listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, context.accountId, context.wabaId, initialSegmentId, starter])

  // "Create segment" opens in a new tab; pick up the new segment when the
  // user comes back to this one.
  useEffect(() => {
    if (!open) return
    window.addEventListener("focus", reloadSegments)
    return () => window.removeEventListener("focus", reloadSegments)
  }, [open, reloadSegments])

  // Resize parameter inputs when the template changes. Prefilled values are
  // applied here, once the template (and so its variable count) is known.
  useEffect(() => {
    if (!selectedTemplate) return
    const pending = pendingParams.current
    pendingParams.current = null
    setInputs((prev) => fitTemplateInputs(spec, pending ?? prev))
  }, [spec, selectedTemplate])

  // Who the campaign goes to, in the API's words. Null while the chosen mode
  // still needs a pick (a tag, a segment).
  const audienceSelector = useMemo((): AudienceSelector | null => {
    switch (audienceMode) {
      case "tag":
        return toSelector(tagAudience)
      case "segment":
        return segmentId ? { segmentId } : null
      case "followUp":
        return followUp ? { followUpCampaignId: followUp.campaignId, followUpFilter: followUp.filter } : null
      default:
        return {}
    }
  }, [audienceMode, tagAudience, segmentId, followUp])
  const selectorKey = audienceSelector ? JSON.stringify(audienceSelector) : ""
  // Columns the message reads with no fallback: a contact missing one is
  // skipped at send, so the count request also asks how many that is.
  const coverageKeys = useMemo(
    () =>
      attributesWithoutFallback([
        ...inputs.bodyParameters,
        inputs.headerText,
        ...inputs.buttonParameters,
        headerMedia?.link ?? "",
      ]),
    [inputs, headerMedia?.link],
  )
  const coverageKey = coverageKeys.join("\u0000")
  const baseKey = audienceMode === "tag" ? JSON.stringify(baseTagSelector(tagAudience) ?? null) : ""

  // Carries on into the review: someone quick would otherwise send before
  // hearing who already has the message.
  const counting = open && step >= 1
  // Audience size, from the same server query the send uses — so contacts who
  // opted out are already left out, and the number is the number messaged.
  useEffect(() => {
    if (!counting) return
    if (!selectorKey) {
      setAudienceCount(null)
      setReceivedCount(0)
      setAudienceLoading(false)
      return
    }
    let live = true
    setAudienceLoading(true)
    const timer = setTimeout(() => {
      previewCampaignAudience({
        accountId: context.accountId,
        ...(JSON.parse(selectorKey) as AudienceSelector),
        templateName,
        ...(skipReceived ? { skipAlreadyReceived: true } : {}),
        ...(coverageKey ? { attributeKeys: coverageKey.split("\u0000") } : {}),
      })
        .then((res) => {
          if (!live) return
          setAudienceCount(res.total)
          setMissingAttributes(res.missingAttributes ?? {})
          setUnreachableCount(res.unreachable ?? 0)
          setReceivedCount(res.alreadyReceived ?? 0)
          setEveryoneCount(res.total + (skipReceived ? (res.alreadyReceived ?? 0) : 0))
        })
        .catch(() => {
          if (!live) return
          setAudienceCount(null)
          setReceivedCount(0)
        })
        .finally(() => live && setAudienceLoading(false))
    }, COUNT_DEBOUNCE_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [counting, selectorKey, coverageKey, templateName, skipReceived, context.accountId])

  // The other tags of the people the starting tags pick. Counted over the
  // starting tags only, so a tag you skip stays listed and can be brought back.
  useEffect(() => {
    if (!open || step !== 1 || baseKey === "" || baseKey === "null") {
      setBreakdown(null)
      setBreakdownTotal(null)
      return
    }
    let live = true
    setBreakdownLoading(true)
    const timer = setTimeout(() => {
      previewCampaignAudience({ accountId: context.accountId, ...(JSON.parse(baseKey) as AudienceSelector) })
        .then((res) => {
          if (!live) return
          setBreakdown(res.tags)
          setBreakdownTotal(res.total)
        })
        .catch(() => {
          if (!live) return
          setBreakdown([])
          setBreakdownTotal(null)
        })
        .finally(() => live && setBreakdownLoading(false))
    }, COUNT_DEBOUNCE_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [open, step, baseKey, context.accountId])

  /** Uploaded with tags: send to exactly that upload. */
  const handleImported = ({ result, tags }: ImportSummary) => {
    loadTags()
    loadAttributeKeys()
    if (tags.length === 0) {
      toast.success(
        `${result.created + result.updated} contacts saved. Label them next time to send to just this upload.`
      )
      return
    }
    // "All of" — everyone in the file carries every one of these tags, and
    // requiring all of them keeps out older contacts that share just one.
    setTagAudience({ include: tags, match: "all", refine: {} })
    setAudienceMode("tag")
  }

  // Only what the user saw and left ticked. A repeating broadcast sends the
  // same template to the same people by design.
  const leavesOut = receivedCount > 0 && skipReceived && scheduleMode !== "repeat"
  const messagedCount = audienceCount != null && scheduleMode === "repeat" ? everyoneCount : audienceCount

  // Priced on the review step, once the template and audience are both settled.
  // Earlier would mean re-pricing on every keystroke of an audience the customer
  // is still choosing, and the estimate walks the same audience query the send
  // does — that is not a cheap call on a large account.
  const estimate = useCostEstimate({
    enabled: open && step === 2,
    accountId: context.accountId,
    phoneNumberId: context.phoneNumberId,
    templateName,
    ...(selectedTemplate?.language ? { templateLanguage: selectedTemplate.language } : {}),
    ...(audienceSelector ?? {}),
    ...(leavesOut ? { skipAlreadyReceived: true } : {}),
  })

  const previewText = useMemo(() => {
    if (!bodyText) return ""
    return fillBodyPreview(bodyText, spec, paramValues, (raw) => resolveTokens(raw, sampleContact))
  }, [bodyText, spec, paramValues, sampleContact])

  // The header line as the contact would read it ("Hi Asha,"): the body alone
  // hid the one variable that sank campaign b1ecb08a.
  const headerPreview = useMemo(
    () => fillHeaderPreview(selectedTemplate, inputs.headerText, (raw) => resolveTokens(raw, sampleContact)),
    [selectedTemplate, inputs.headerText, sampleContact]
  )

  const stepValid = (): string | null => {
    if (step === 0) {
      if (!templateName || templateMissing) return "Pick an approved template"
      // Everything the template takes, checked the way the server checks it:
      // a missing value fails every recipient identically at Meta, after the
      // audience has already been snapshotted.
      const problems = templateInputProblems(spec, inputs, headerMedia)
      if (problems.length) return problems[0]
    }
    if (step === 1) {
      if (audienceMode === "tag" && !audienceSelector) return "Pick a label"
      if (audienceMode === "segment" && !segmentId) return "Pick a segment"
      if (audienceCount === 0 && receivedCount > 0) return "Everyone here already received this template. Untick “Skip them” to send it again"
      if (audienceCount === 0) return "Nobody in this audience can be messaged. Pick another."
    }
    if (step === 2) {
      if (audienceLoading) return "Still counting who this reaches. Try again in a moment"
      if (scheduleMode === "later") {
        if (!scheduledLocal) return "Pick a date and time"
        if (new Date(scheduledLocal).getTime() <= Date.now()) return "Scheduled time must be in the future"
      }
      if (scheduleMode === "repeat") {
        if (audienceMode === "followUp") return "A follow-up can't repeat. Pick another audience or send it once"
        if (repeatError) return repeatError
      }
    }
    return null
  }

  const goNext = () => {
    const err = stepValid()
    if (err) {
      toast.error(err)
      return
    }
    // Entering the audience step: offer one label per campaign run by default.
    if (step === 0 && !labelsTouched) setLabels([suggestCampaignLabel(effectiveName)])
    setStep((s) => Math.min(s + 1, STEPS.length - 1))
  }

  const changeLabels = (next: string[]) => {
    setLabels(next)
    setLabelsTouched(true)
  }

  const handleCreate = async () => {
    const err = stepValid()
    if (err) {
      toast.error(err)
      return
    }
    setCreateError(null)
    setIsCreating(true)
    try {
      if (scheduleMode === "repeat") {
        const series = await createCampaignSeries({
          accountId: context.accountId,
          wabaId: context.wabaId,
          phoneNumberId: context.phoneNumberId,
          name: effectiveName,
          templateName,
          templateLanguage: selectedTemplate?.language || "en_US",
          ...templateInputPayload(spec, inputs),
          ...(headerFormat && headerMedia ? { headerMedia } : {}),
          ...(trackLinks ? { trackLinks: true } : {}),
          ...(labels.length ? { recipientTags: labels } : {}),
          ...(audienceSelector ?? {}),
          timeZone: timezone,
          runAt: repeatRuns.map((d) => d.toISOString()),
        })
        toast.success(
          `Repeating broadcast set: ${series.runs.length} send${series.runs.length === 1 ? "" : "s"}, first ${formatRun(new Date(series.runs[0].runAt))}`
        )
        handleOpenChange(false)
        onCreated()
        return
      }
      const created = await createCampaign({
        accountId: context.accountId,
        wabaId: context.wabaId,
        phoneNumberId: context.phoneNumberId,
        name: effectiveName,
        templateName,
        templateLanguage: selectedTemplate?.language || "en_US",
        ...templateInputPayload(spec, inputs),
        ...(headerFormat && headerMedia ? { headerMedia } : {}),
        ...(trackLinks ? { trackLinks: true } : {}),
        ...(autoRetry ? { autoRetryMarketingLimit: true } : {}),
        ...(leavesOut ? { skipAlreadyReceived: true } : {}),
        ...(labels.length ? { recipientTags: labels } : {}),
        // At most one audience selector; none means everyone not opted out.
        ...(audienceSelector ?? {}),
        ...(scheduleMode === "later" ? { scheduledAt: new Date(scheduledLocal).toISOString() } : {}),
      })
      toast.success(scheduleMode === "later" ? "Campaign scheduled" : "Campaign started")
      handleOpenChange(false)
      onCreated(created)
    } catch (e) {
      // 400s (empty audience, past schedule) stay inline on the review step
      if (getErrorStatus(e) === 400) {
        setCreateError(getErrorMessage(e))
      } else {
        toastActionError(e, "Failed to create campaign")
      }
    } finally {
      setIsCreating(false)
    }
  }

  const selectedSegment = segments.find((s) => s.id === segmentId)
  const followUpLabel = followUp
    ? `${FOLLOW_UP_FILTER_LABELS[followUp.filter]} to ${followUp.campaignName || "an earlier campaign"}`
    : ""
  const audienceLabel =
    audienceMode === "tag"
      ? `Labels: ${describeTagAudience(tagAudience)}`
      : audienceMode === "segment"
        ? `Segment: ${selectedSegment?.name || segmentId}`
        : audienceMode === "followUp"
          ? followUpLabel
          : "All contacts"

  return (
    <Dialog open={open} onOpenChange={(now) => !isCreating && handleOpenChange(now)}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{DIALOG_TITLE[prefill?.kind ?? "new"]}</DialogTitle>
          <DialogDescription>
            Step {step + 1} of {STEPS.length}: {STEPS[step]}
          </DialogDescription>
        </DialogHeader>

        {/* Before the customer builds a campaign Meta would refuse: the backend
            also refuses to send it now, with the same reason. */}
        <MetaHealthBanner
          accountId={context.accountId}
          phoneNumberId={context.phoneNumberId}
          showLimited
        />

        {/* Step indicator */}
        <div className="flex items-center gap-1">
          {STEPS.map((label, i) => (
            <div
              key={label}
              className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-primary" : "bg-muted"}`}
            />
          ))}
        </div>

        {step === 0 && (
          <div className="space-y-4">
            <div className="grid gap-2">
              <Label>Template</Label>
              <Select
                value={selectedTemplate ? templateKey(selectedTemplate) : ""}
                onValueChange={(key) => {
                  const picked = templateOfKey(templates, key)
                  if (!picked) return
                  setTemplateName(picked.name)
                  setTemplateLanguage(picked.language ?? "")
                  setSkipPick(null)
                }}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      templatesLoading
                        ? "Loading templates..."
                        : templates.length
                          ? "Select an approved template"
                          : templatesFailed
                            ? "Templates not loaded"
                            : "No approved templates yet"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((t) => (
                    <SelectItem key={templateKey(t)} value={templateKey(t)}>
                      {t.name} ({t.language})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {templatesFailed ? (
                <LoadFailed message="Couldn't load your templates." onRetry={loadTemplates} />
              ) : !templatesLoading && templates.length === 0 ? (
                <NoApprovedTemplates templates={allTemplates} returnTo="/dashboard/campaigns?new=1" />
              ) : templateMissing ? (
                <p className="text-xs text-destructive">
                  &quot;{templateName}&quot; isn&apos;t an approved template any more. Pick another one.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Only approved templates can be sent as broadcasts.
                </p>
              )}
              {/* A starter can't choose the template — it has to be one Meta
                  approved for this account — so it says what to look for. */}
              {starter && (
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">For this goal:</span>{" "}
                  {starter.templateHint}
                </p>
              )}
              {prefill?.kind === "followUp" && followUp?.filter !== "not_received" && (
                <p className="text-xs text-muted-foreground">
                  A follow-up usually says something new: a reminder, a deadline, or a different offer.
                </p>
              )}
            </div>

            {selectedTemplate && headerFormat && (
              <TemplateHeaderMediaField
                key={templateKey(selectedTemplate)}
                format={headerFormat}
                value={headerMedia}
                onChange={setHeaderMedia}
                accountId={context.accountId}
                phoneNumberId={context.phoneNumberId}
                // A campaign resolves tokens once, at creation, against each
                // recipient — so a per-contact header URL genuinely works here.
                allowTokens
                clearWhenGone
              />
            )}

            {selectedTemplate && (
              <TemplateInputsFields
                spec={spec}
                values={inputs}
                onChange={setInputs}
                attributeKeys={attributeKeys}
                idPrefix="campaign"
              />
            )}

            {selectedTemplate && (
              <div className="rounded-md border bg-muted/50 p-3 space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Preview: {selectedTemplate.language}
                  {!templateNeedsNoInputs(spec) &&
                    (sampleContact
                      ? `, as ${sampleContact.name || sampleContact.waId} would see it`
                      : ", no contact to sample")}
                </p>
                {headerPreview && <p className="text-sm font-semibold whitespace-pre-wrap">{headerPreview}</p>}
                <p className="text-sm whitespace-pre-wrap">{previewText || "(no body text)"}</p>
              </div>
            )}

            <div className="grid gap-2">
              <Label htmlFor="campaign-name">
                Campaign name <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="campaign-name"
                maxLength={200}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={defaultCampaignName(templateName) || "Named after the template and today's date"}
              />
              <p className="text-xs text-muted-foreground">Only you see this. It isn&apos;t sent.</p>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            {/* New people arrive as a file more often than as a tag. Uploading
                here tags them and points the audience at exactly that upload,
                without leaving the wizard. */}
            <div className="flex flex-col gap-3 rounded-md border border-dashed p-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">Sending to new contacts?</p>
                <p className="text-xs text-muted-foreground">
                  Upload a CSV or Excel file, label it, and this campaign goes to exactly those people.
                </p>
              </div>
              <Button type="button" variant="outline" className="shrink-0" onClick={() => setImportOpen(true)}>
                <FileUp className="mr-1.5 h-4 w-4" /> Upload contacts
              </Button>
            </div>

            <RadioGroup value={audienceMode} onValueChange={(v) => setAudienceMode(v as AudienceMode)}>
              {followUp && (
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/30 bg-primary-soft/40 p-3">
                  <RadioGroupItem value="followUp" id="audience-follow-up" />
                  <Label htmlFor="audience-follow-up" className="cursor-pointer">
                    <Reply className="mr-1 inline h-3.5 w-3.5" />
                    People from {followUp.campaignName ? `“${followUp.campaignName}”` : "the earlier campaign"} who
                  </Label>
                  <div className="w-full sm:w-auto sm:min-w-40 sm:flex-1">
                    <Select
                      value={followUp.filter}
                      onValueChange={(v) => {
                        setFollowUp({ ...followUp, filter: v as FollowUpFilter })
                        setAudienceMode("followUp")
                      }}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FOLLOW_UP_FILTER_ORDER.map((f) => (
                          <SelectItem key={f} value={f}>
                            {FOLLOW_UP_FILTER_LABELS[f].toLowerCase()}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
              <div className="flex items-center gap-2 rounded-md border p-3">
                <RadioGroupItem value="all" id="audience-all" />
                <Label htmlFor="audience-all" className="flex-1 cursor-pointer">
                  All contacts
                  <span className="block text-xs font-normal text-muted-foreground">
                    Everyone except people who opted out.
                  </span>
                </Label>
              </div>
              <div
                className={`rounded-md border p-3 ${audienceMode === "tag" ? "border-primary/40" : ""}`}
              >
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="tag" id="audience-tag" />
                  <Label htmlFor="audience-tag" className="flex-1 cursor-pointer">
                    Contacts with labels
                    <span className="block text-xs font-normal text-muted-foreground">
                      {audienceMode === "tag" && tagAudience.include.length
                        ? describeTagAudience(tagAudience)
                        : "One or more labels, then keep or skip people by their other labels."}
                    </span>
                  </Label>
                </div>
                {audienceMode === "tag" && (
                  <div className="mt-3 border-t pt-3">
                    <TagAudiencePicker
                      value={tagAudience}
                      onChange={setTagAudience}
                      knownTags={knownTags}
                      onRetry={tagsFailed ? () => void loadTags() : undefined}
                      breakdown={breakdown}
                      breakdownTotal={breakdownTotal}
                      breakdownLoading={breakdownLoading}
                    />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-md border p-3">
                <RadioGroupItem value="segment" id="audience-segment" />
                <Label htmlFor="audience-segment" className="cursor-pointer">
                  Segment
                </Label>
                <div className="w-full sm:w-auto sm:flex-1">
                  {segments.length ? (
                    <Select
                      value={segmentId}
                      onValueChange={(v) => {
                        setSegmentId(v)
                        setAudienceMode("segment")
                      }}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue placeholder="Select segment" />
                      </SelectTrigger>
                      <SelectContent>
                        {segments.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name} ({s.memberCount ?? "?"} members)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : segmentsFailed ? (
                    <div className="flex h-9 items-center justify-between gap-2 text-sm text-muted-foreground">
                      <span>Couldn&apos;t load your segments</span>
                      <Button type="button" variant="link" size="sm" className="h-9 px-0" onClick={reloadSegments}>
                        Try again
                      </Button>
                    </div>
                  ) : (
                    // New tab so the wizard's progress survives; the focus
                    // listener above refetches segments on return.
                    <div className="flex h-9 items-center justify-between gap-2 text-sm text-muted-foreground">
                      <span>No segments yet</span>
                      <Button asChild variant="link" size="sm" className="h-9 px-0">
                        <a href="/dashboard/segments/new" target="_blank" rel="noopener noreferrer">
                          <Plus className="h-3.5 w-3.5" /> Create segment
                        </a>
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </RadioGroup>

            <div className="flex items-center gap-3 rounded-md border bg-muted/50 p-4">
              <Users className="h-5 w-5 shrink-0 text-muted-foreground" />
              {audienceLoading ? (
                <span className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Counting the audience...
                </span>
              ) : audienceCount == null ? (
                <span className="text-sm text-muted-foreground">
                  {audienceMode === "tag"
                    ? "Pick a label to see how many it reaches."
                    : audienceMode === "segment"
                      ? "Pick a segment to see how many it reaches."
                      : "Audience size unknown."}
                </span>
              ) : audienceCount === 0 ? (
                <span className="text-sm">
                  <span className="font-medium text-destructive">
                    {receivedCount > 0
                      ? "Everyone here already received this template."
                      : audienceMode === "followUp"
                        ? "Nobody from that campaign matches, or they have opted out since."
                        : "Nobody in this audience can be messaged."}
                  </span>
                  <span className="mt-1 block text-muted-foreground">
                    {receivedCount > 0
                      ? "Untick “Skip them” to send it again, or pick another audience."
                      : audienceMode === "tag"
                        ? "Remove a Skip or Only, or pick another label."
                        : "Pick another audience, or upload the people you want to reach."}
                  </span>
                </span>
              ) : (
                <span className="text-sm">
                  <span className="font-semibold">{audienceCount}</span> contact
                  {audienceCount === 1 ? "" : "s"} will get this campaign
                  <span className="block text-xs text-muted-foreground">
                    People who opted out are never messaged.
                  </span>
                  {unreachableCount > 0 && (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{unreachableCount.toLocaleString()}</span> of them{" "}
                      {unreachableCount === 1 ? "is" : "are"} skipped: Meta couldn&apos;t deliver the last 2 messages
                      to {unreachableCount === 1 ? "that number" : "those numbers"} (not reachable on WhatsApp).
                    </span>
                  )}
                </span>
              )}
            </div>
            {audienceCount != null && receivedCount > 0 && (
              <div className="space-y-3 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm">
                <p>
                  <span className="font-medium">
                    {receivedCount.toLocaleString()} of{" "}
                    {everyoneCount.toLocaleString()}
                  </span>{" "}
                  already received this template from an earlier campaign.
                  {!alwaysTheSame && " If your message says something new this time, send it to everyone."}
                </p>
                <div className="flex min-h-6 items-center gap-2">
                  <Checkbox
                    id="skip-received"
                    checked={skipReceived}
                    onCheckedChange={(v) => setSkipPick(v === true)}
                  />
                  <Label htmlFor="skip-received" className="flex-1 cursor-pointer py-1">
                    Skip them
                  </Label>
                </div>
              </div>
            )}
            {Object.entries(missingAttributes)
              .filter(([key, n]) => n > 0 && coverageKeys.includes(key))
              .map(([key, n]) => (
                <div
                  key={key}
                  className="space-y-2 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm"
                >
                  <p>
                    <span className="font-medium">
                      {n.toLocaleString()} of {(audienceCount ?? n).toLocaleString()}
                    </span>{" "}
                    {(audienceCount ?? n) === 1 ? "contact" : "contacts"} {n === 1 ? "has" : "have"} no <span className="font-medium">{coverageLabel(key)}</span>. They
                    are skipped unless you give a fallback to send instead.
                  </p>
                  <div className="flex gap-2">
                    <Input
                      value={fallbackDrafts[key] ?? ""}
                      onChange={(e) => setFallbackDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                      placeholder={`Fallback for ${coverageLabel(key)}, e.g. ${key === "@name" ? "there" : "N/A"}`}
                      className="h-9 min-w-0 bg-background"
                      maxLength={100}
                      aria-label={`Fallback for ${coverageLabel(key)}`}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 shrink-0"
                      disabled={!fallbackDrafts[key]?.trim()}
                      onClick={() => {
                        const fallback = fallbackDrafts[key] ?? ""
                        setInputs((prev) => ({
                          bodyParameters: addFallback(prev.bodyParameters, key, fallback),
                          headerText: prev.headerText ? addFallback([prev.headerText], key, fallback)[0] : "",
                          buttonParameters: addFallback(prev.buttonParameters, key, fallback),
                        }))
                        if (headerMedia?.link) {
                          setHeaderMedia({ ...headerMedia, link: addFallback([headerMedia.link], key, fallbackDrafts[key] ?? "")[0] })
                        }
                      }}
                    >
                      Use fallback
                    </Button>
                  </div>
                </div>
              ))}

            {/* The starter wanted a named segment and the account doesn't have
                it yet. Offering to build it beats silently sending to everyone
                under a campaign named "Win-back". New tab, so the wizard keeps
                its progress; the focus listener above reloads segments. */}
            {starter &&
              starterSegmentName(starter) &&
              !segmentsFailed &&
              !segments.some((s) => s.name === starterSegmentName(starter)) && (
                <p className="text-xs text-muted-foreground">
                  This goal usually sends to{" "}
                  <span className="font-medium text-foreground">{starterSegmentName(starter)}</span>
                  , which doesn&apos;t exist yet.{" "}
                  <a
                    href={`/dashboard/segments/new?starter=${encodeURIComponent(starter.segmentStarterId ?? "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-4 hover:text-foreground"
                  >
                    Build it
                  </a>{" "}
                  and it appears here.
                </p>
              )}

            <Separator />

            <div className="space-y-3">
              <div className="space-y-1">
                <p className="text-sm font-medium">Label everyone this campaign reaches</p>
                <p className="text-xs text-muted-foreground">
                  Each contact gets these labels once their message is sent, so tomorrow you can see who
                  got it and whom to follow up. Skipped and failed contacts aren&apos;t labelled. These labels
                  don&apos;t start drips or automations.
                </p>
              </div>
              <TagChipsEditor
                value={labels}
                onChange={changeLabels}
                knownTags={knownTags.map((t) => t.tag)}
                max={MAX_CAMPAIGN_LABELS}
                placeholder="e.g. follow-up"
                createLabel="Create label"
                emptyText="No labels. Contacts won't be labelled."
              />
              {!labelsTouched && labels.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Suggested from the campaign name and today&apos;s date. Remove it or add your own.
                </p>
              )}
            </div>

            <CsvImportDialog
              open={importOpen}
              onOpenChange={setImportOpen}
              accountId={context.accountId}
              onImported={handleImported}
              defaultTags={[suggestCampaignLabel("upload")]}
              doneLabel="Send to these contacts"
            />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <RadioGroup
              value={scheduleMode}
              onValueChange={(v) => setScheduleMode(v as "now" | "later" | "repeat")}
            >
              <div className="flex items-center gap-2 rounded-md border p-3">
                <RadioGroupItem value="now" id="schedule-now" />
                <Label htmlFor="schedule-now" className="flex-1 cursor-pointer">
                  Send now
                </Label>
              </div>
              <div className="flex items-center gap-2 rounded-md border p-3">
                <RadioGroupItem value="later" id="schedule-later" />
                <Label htmlFor="schedule-later" className="cursor-pointer">
                  Schedule
                </Label>
                <div className="min-w-0 flex-1">
                  <Input
                    type="datetime-local"
                    value={scheduledLocal}
                    onChange={(e) => {
                      setScheduledLocal(e.target.value)
                      setScheduleMode("later")
                    }}
                    className="h-8 min-w-0"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-md border p-3">
                <RadioGroupItem value="repeat" id="schedule-repeat" disabled={audienceMode === "followUp"} />
                <Label htmlFor="schedule-repeat" className="flex-1 cursor-pointer">
                  Repeat
                  <span className="block text-xs font-normal text-muted-foreground">
                    {audienceMode === "followUp"
                      ? "Not for a follow-up: it would message the same people every day."
                      : "Send on a schedule: every day this week, weekdays at 10:00, and so on."}
                  </span>
                </Label>
              </div>
            </RadioGroup>
            {scheduleMode === "later" && (
              <p className="text-xs text-muted-foreground">
                Times are in your timezone ({timezone}); sent to the server as UTC.
              </p>
            )}

            {scheduleMode === "repeat" && (
              <div className="space-y-3 rounded-md border p-3">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">On these days</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAYS.map((label, day) => {
                      const on = repeatWeekdays.includes(day)
                      return (
                        <Button
                          key={label}
                          type="button"
                          size="sm"
                          variant={on ? "default" : "outline"}
                          className="h-8 w-12 px-0"
                          aria-pressed={on}
                          onClick={() =>
                            setRepeatWeekdays((prev) =>
                              on ? prev.filter((d) => d !== day) : [...prev, day].sort()
                            )
                          }
                        >
                          {label}
                        </Button>
                      )
                    })}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="grid gap-1.5">
                    <Label htmlFor="repeat-time" className="text-xs text-muted-foreground">
                      At
                    </Label>
                    <Input
                      id="repeat-time"
                      type="time"
                      value={repeatTime}
                      onChange={(e) => setRepeatTime(e.target.value)}
                      className="h-9"
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="repeat-start" className="text-xs text-muted-foreground">
                      From
                    </Label>
                    <Input
                      id="repeat-start"
                      type="date"
                      value={repeatStart}
                      min={localDateString()}
                      onChange={(e) => {
                        setRepeatStart(e.target.value)
                        if (e.target.value > repeatEnd) setRepeatEnd(e.target.value)
                      }}
                      className="h-9"
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="repeat-end" className="text-xs text-muted-foreground">
                      Until
                    </Label>
                    <Input
                      id="repeat-end"
                      type="date"
                      value={repeatEnd}
                      min={repeatStart}
                      onChange={(e) => setRepeatEnd(e.target.value)}
                      className="h-9"
                    />
                  </div>
                </div>
                {repeatError ? (
                  <p className="text-xs text-destructive">{repeatError}</p>
                ) : (
                  <div className="space-y-1 text-xs text-muted-foreground">
                    <p>
                      <span className="font-medium text-foreground">{repeatSummary}</span>, first{" "}
                      {formatRun(repeatRuns[0])}, last {formatRun(repeatRuns[repeatRuns.length - 1])} (
                      {timezone}).
                    </p>
                    <p>
                      Each send picks its audience at its own time, so people who opt in or get labelled
                      during the week are included. Labels ending in a date move to each send&apos;s day. Up
                      to {MAX_SERIES_RUNS} sends.
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-start justify-between gap-4 rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">Track link clicks</p>
                <p className="text-xs text-muted-foreground">
                  Replaces any web address in your variables with a short tracking link, so you can see
                  who clicked. It changes the address recipients see, which is why it&apos;s off unless
                  you ask for it.
                </p>
              </div>
              <Switch checked={trackLinks} onCheckedChange={setTrackLinks} />
            </div>

            {/* One-off campaigns only: a repeating broadcast doesn't carry it yet. */}
            {scheduleMode !== "repeat" && (
              <div className="flex items-start justify-between gap-4 rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Retry Meta&apos;s marketing limit automatically</p>
                  <p className="text-xs text-muted-foreground">
                    When Meta holds a marketing message back because the person got too many (error
                    131049), send it once more 24 hours later. Meta charges for each retry that&apos;s
                    delivered. Works best for contacts who know you; people who never messaged you are
                    usually held back again.
                  </p>
                </div>
                <Switch
                  checked={autoRetry}
                  onCheckedChange={setAutoRetry}
                  aria-label="Retry Meta's marketing limit automatically"
                />
              </div>
            )}

            {scheduleMode === "repeat" && !repeatError && (
              <p className="text-xs text-muted-foreground">
                The estimate below is for one send to today&apos;s audience. Each send is priced when it
                goes out.
              </p>
            )}
            <CostEstimate {...estimate} />

            <div className="rounded-md border p-4 space-y-2">
              <p className="text-sm font-medium">Summary</p>
              <dl className="text-sm space-y-1">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Campaign</dt>
                  <dd className="text-right font-medium">{effectiveName}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Template</dt>
                  <dd className="text-right">
                    {templateName} ({selectedTemplate?.language})
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Audience</dt>
                  <dd className="text-right">
                    {audienceLabel}
                    {messagedCount != null
                      ? ` (${messagedCount} contact${messagedCount === 1 ? "" : "s"})`
                      : ""}
                  </dd>
                </div>
                {receivedCount > 0 && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Already received it</dt>
                    <dd className="text-right">
                      {receivedCount.toLocaleString()} {leavesOut ? "skipped" : "will get it again"}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Labels</dt>
                  <dd className="text-right">{labels.length ? labels.join(", ") : "None"}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Link tracking</dt>
                  <dd>{trackLinks ? "On" : "Off"}</dd>
                </div>
                {scheduleMode !== "repeat" && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Automatic retry</dt>
                    <dd>{autoRetry ? "Once, after 24h" : "Off"}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Schedule</dt>
                  <dd className="text-right">
                    {scheduleMode === "now"
                      ? "Send immediately"
                      : scheduleMode === "repeat"
                        ? repeatSummary
                        : scheduledLocal
                          ? new Date(scheduledLocal).toLocaleString()
                          : "-"}
                  </dd>
                </div>
              </dl>
            </div>

            {createError && <p role="alert" className="text-sm text-destructive">{createError}</p>}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          {step > 0 && (
            <Button variant="outline" onClick={() => setStep(step - 1)} disabled={isCreating}>
              Back
            </Button>
          )}
          {step < STEPS.length - 1 ? (
            <Button onClick={goNext}>Next</Button>
          ) : (
            <Button onClick={handleCreate} disabled={isCreating}>
              {isCreating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {scheduleMode === "later"
                ? "Schedule campaign"
                : scheduleMode === "repeat"
                  ? "Start repeating"
                  : "Send campaign"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
