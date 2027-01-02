"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { getErrorMessage } from "@/lib/errors"
import { Loader2, SearchX } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { DetailHeader, DetailPane, DetailSection } from "@/components/detail-pane"
import { DraftNote } from "@/components/draft-note"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ListSkeleton } from "@/components/list-pane"
import { PersonRow } from "@/components/person-row"
import { EmptyState } from "@/components/empty-state"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "react-hot-toast"
import {
  createSegment,
  updateSegment,
  previewSegment,
  type Campaign,
  type Contact,
  type Segment,
  type SegmentPreviewResult,
  type SegmentRules,
  type SegmentType,
} from "@/services/api"
import { ContactPicker } from "@/components/contact-picker"
import {
  useAds,
  useCampaigns,
  useContactAttributeKeys,
  useContactTags,
  useContacts,
} from "@/hooks/use-queries"
import { useFormDraft, useKeepForm } from "@/hooks/use-form-draft"
import { hasAudienceAsk } from "@/lib/audience-ask"
import { segmentDraftId } from "@/lib/form-drafts"
import { AD_PICKER_DAYS, adNameResolver } from "@/lib/ads"
import {
  MAX_TOTAL_CONDITIONS,
  type GroupDraft,
  countConditions,
  describeGroup,
  emptyCondition,
  fromApiGroup,
  groupErrors,
  parseRulesErrorIndex,
  toApiGroup,
} from "@/lib/segment-rules"
import { RuleGroupEditor } from "./rule-group-editor"
import { AiSegmentPrompt } from "./ai-segment-prompt"
import type { SegmentStarter } from "@/lib/segment-starters"

const PREVIEW_DEBOUNCE_MS = 500
const PREVIEW_SAMPLE_LIMIT = 10

interface SegmentForm {
  name: string
  description: string
  type: SegmentType
  memberIds: string[]
  group: GroupDraft
}

interface BuilderProps {
  accountId: string
  onSaved: (segment: Segment) => void
  segment?: Segment | null
  /**
   * Pre-fills a new segment from `lib/segment-starters.ts`. Kept separate from
   * `segment` on purpose: passing a synthetic segment would flip `isEdit`, and
   * the builder would try to PATCH a segment that doesn't exist yet. Ignored
   * when editing.
   */
  starter?: SegmentStarter | null
  /** The address's name for that starter. */
  from?: string
}

export function SegmentBuilder(props: BuilderProps) {
  const [discarded, setDiscarded] = useState(0)
  return <Builder key={discarded} {...props} onDiscarded={() => setDiscarded((n) => n + 1)} />
}

function formOf(segment: Segment | null | undefined, seed: SegmentStarter | null | undefined): SegmentForm {
  return {
    name: segment?.name || seed?.name || "",
    description: segment?.description || seed?.description || "",
    type: segment?.type ?? "dynamic",
    memberIds: [],
    // One tree, nestable. A saved segment from before nesting is a group with no
    // nesting, so it loads unchanged; starters are flat by construction.
    group: segment?.rules?.conditions?.length
      ? fromApiGroup(segment.rules)
      : {
          combinator: seed?.combinator || "and",
          conditions: seed?.conditions.length ? seed.conditions.map((c) => ({ ...c })) : [emptyCondition()],
        },
  }
}

function Builder({ accountId, segment, starter, from, onSaved, onDiscarded }: BuilderProps & { onDiscarded: () => void }) {
  const isEdit = !!segment
  // Described on another page just now: that is what they want built, not the
  // last draft. Named as no draft is, so the last one stays until the AI answers.
  const [asked] = useState(() => (hasAudienceAsk() ? `asked ${Date.now()}` : ""))
  const base = formOf(segment, isEdit ? null : starter)
  const kept = useFormDraft(segmentDraftId(accountId, segment?.id), base, asked || from)
  const [start] = useState(() => {
    const given = kept.saved ?? base
    // What it is can't be changed once it exists.
    return segment ? { ...given, type: base.type } : given
  })

  const [name, setName] = useState(start.name)
  const [description, setDescription] = useState(start.description)
  /**
   * Immutable after creation — the server refuses a change, and rightly: going
   * dynamic → static would have to freeze a live query into a list, and static →
   * dynamic would have to invent rules that reproduce a hand-picked one.
   */
  const [segmentType, setSegmentType] = useState<SegmentType>(start.type)
  /** Static segments only: the initial membership, chosen at creation. */
  const [memberIds, setMemberIds] = useState<string[]>(start.memberIds)
  const isStatic = segmentType === "static"
  const [rootGroup, setRootGroup] = useState<GroupDraft>(start.group)

  const form: SegmentForm = { name, description, type: segmentType, memberIds, group: rootGroup }
  useKeepForm(kept, form)

  const [preview, setPreview] = useState<SegmentPreviewResult | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  // Rules signature the current preview belongs to — save requires a match.
  const [previewedSignature, setPreviewedSignature] = useState<string | null>(null)
  const previewSeq = useRef(0)

  const [isSaving, setIsSaving] = useState(false)
  /**
   * What the last AI fill replaced, for Undo. Cleared by any hand edit of the
   * rules: an Undo then would throw away that edit too.
   */
  const [aiUndo, setAiUndo] = useState<{ group: GroupDraft; name: string; aiName: string | null } | null>(null)
  const [serverRowError, setServerRowError] = useState<{ index: number | null; message: string } | null>(null)

  // Attribute keys and tags both come from dedicated server-side aggregates,
  // complete across every contact. The contact sample is only a fallback for
  // attribute keys if that endpoint fails. Campaign options feed the
  // campaign-behavior condition.
  //
  // All four are shared hooks, so opening this builder from the segments list
  // — or after the drip builder, which asks for the same vocabulary — reuses
  // what is already cached instead of refetching it per builder.
  const { data: attributeKeysData } = useContactAttributeKeys(accountId)
  const { data: contactSample } = useContacts(accountId, { limit: 100 })
  const { data: tagsData } = useContactTags(accountId)
  const { data: campaignsData } = useCampaigns(accountId)
  const { data: adsData } = useAds(accountId, AD_PICKER_DAYS)
  const ads = useMemo(() => adsData ?? [], [adsData])

  // Server order for tags is by usage; kept, so the tag most contacts carry is
  // the first one offered rather than whatever sorts alphabetically.
  const knownTags: string[] = useMemo(
    () => (Array.isArray(tagsData) ? tagsData.map((t) => t.tag) : []),
    [tagsData],
  )
  const campaigns: Campaign[] = useMemo(
    () => (Array.isArray(campaignsData) ? campaignsData : []),
    [campaignsData],
  )
  const attributeKeys: string[] = useMemo(() => {
    const keys = new Set<string>(Array.isArray(attributeKeysData) ? attributeKeysData : [])
    const items: Contact[] = Array.isArray(contactSample?.items) ? contactSample.items : []
    for (const c of items) {
      Object.keys(c.attributes || {}).forEach((k) => keys.add(k))
    }
    return [...keys].sort()
  }, [attributeKeysData, contactSample])

  // Every problem in the tree, including group-level ones (an empty group, a
  // breached cap) — the server rejects the whole rule set, so a row-only check
  // would let the preview 400 with nothing marked.
  const ruleErrors = useMemo(() => groupErrors(rootGroup), [rootGroup])
  const rulesValid = ruleErrors.length === 0

  /**
   * The rule tree read back as one sentence.
   *
   * A row of dropdowns can be filled in correctly and still not say what the
   * user meant — especially once a nested group mixes AND with OR. This is the
   * line they can check before saving, and the only place the rule is stated
   * in language rather than in widgets. Only rendered while the tree is valid;
   * describing a half-finished condition would read as nonsense.
   */
  const ruleSentence = useMemo(() => {
    if (isStatic || !rulesValid) return null
    const nameOf = (id: string) => campaigns.find((c) => c.id === id)?.name
    return describeGroup(toApiGroup(rootGroup), nameOf, 1, adNameResolver(ads))
  }, [isStatic, rulesValid, rootGroup, campaigns, ads])

  const rulesSignature = useMemo(
    () => (rulesValid ? JSON.stringify(toApiGroup(rootGroup)) : null),
    [rulesValid, rootGroup]
  )

  // Debounced live preview — only when every row is complete, and stale
  // responses are discarded via a sequence counter. A static segment has no
  // rules to preview: its membership is the list you picked.
  useEffect(() => {
    if (isStatic) return
    if (!rulesSignature) {
      setPreview(null)
      setPreviewError(null)
      setPreviewLoading(false)
      return
    }
    const seq = ++previewSeq.current
    setPreviewLoading(true)
    const timer = setTimeout(() => {
      previewSegment(accountId, JSON.parse(rulesSignature), PREVIEW_SAMPLE_LIMIT)
        .then((res) => {
          if (seq !== previewSeq.current) return
          setPreview(res ?? null)
          setPreviewError(null)
          setPreviewedSignature(rulesSignature)
          setServerRowError(null)
        })
        .catch((err) => {
          if (seq !== previewSeq.current) return
          const message = getErrorMessage(err) || "Preview failed"
          setPreviewError(message)
          setPreview(null)
          const index = parseRulesErrorIndex(message)
          if (index != null) setServerRowError({ index, message })
        })
        .finally(() => {
          if (seq === previewSeq.current) setPreviewLoading(false)
        })
    }, PREVIEW_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [rulesSignature, accountId, isStatic])

  const updateRootGroup = (next: GroupDraft) => {
    setServerRowError(null)
    setAiUndo(null)
    setRootGroup(next)
  }

  // The AI answers a couple of seconds after the click. Its result must meet
  // the rules and name as they are then, not as they were when the request
  // started: a name typed meanwhile is the owner's, and Undo must restore the
  // edits made while waiting.
  const latest = useRef({ rootGroup, name })
  latest.current = { rootGroup, name }

  const applyAiRules = (rules: SegmentRules, suggestedName: string) => {
    const { rootGroup: currentGroup, name: currentName } = latest.current
    // Only an empty name is filled in: a name the owner typed is theirs.
    const aiName = !currentName.trim() && suggestedName.trim() ? suggestedName.trim() : null
    // Keep the first state an AI fill replaced, so Undo after two fills in a
    // row goes back to the owner's own rules, not to the first AI draft.
    setAiUndo((prev) => prev ?? { group: currentGroup, name: currentName, aiName })
    setServerRowError(null)
    setRootGroup(fromApiGroup(rules))
    if (aiName) {
      setName(aiName)
      setAiUndo((prev) => (prev && !prev.aiName ? { ...prev, aiName } : prev))
    }
  }

  const undoAiRules = () => {
    if (!aiUndo) return
    setServerRowError(null)
    setRootGroup(aiUndo.group)
    // The name goes back only if it is still the one the AI put there.
    if (aiUndo.aiName && name === aiUndo.aiName) setName(aiUndo.name)
    setAiUndo(null)
  }

  const canSave = isStatic
    ? // A static segment can start empty — contacts are added later on the
      // segment page — so only the name gates saving.
      !!name.trim()
    : !!name.trim() &&
      rulesValid &&
      !!rulesSignature &&
      previewedSignature === rulesSignature &&
      !previewLoading

  const handleSave = async () => {
    if (!canSave) return
    if (!isStatic && !rulesSignature) return
    setIsSaving(true)
    setServerRowError(null)
    try {
      let saved: Segment
      const rules = rulesSignature ? JSON.parse(rulesSignature) : undefined
      if (isEdit && segment) {
        saved = await updateSegment(segment.id, {
          accountId,
          name: name.trim(),
          // Sent when empty too, or one that was cleared would stay.
          description: description.trim(),
          // Membership, not rules, defines a static segment — sending rules
          // for one is a 400.
          ...(isStatic ? {} : { rules }),
        })
        toast.success("Segment updated")
      } else {
        saved = await createSegment({
          accountId,
          name: name.trim(),
          description: description.trim() || undefined,
          type: segmentType,
          // Exactly one of these: rules define a dynamic segment, a contact
          // list defines a static one, and the server refuses both or neither.
          ...(isStatic ? { contactIds: memberIds } : { rules }),
        })
        toast.success("Segment created")
      }
      kept.forget(form)
      onSaved(saved)
    } catch (err) {
      // Only now: once it is saved, the button stays off until the next page is there.
      setIsSaving(false)
      const message = getErrorMessage(err) || "Failed to save segment"
      const index = parseRulesErrorIndex(message)
      if (index != null) {
        setServerRowError({ index, message })
      } else {
        toast.error(message)
      }
    }
  }

  const matching = preview?.total
  const headline = isStatic
    ? isEdit
      ? "Fixed list"
      : `${memberIds.length.toLocaleString()} on this list`
    : !rulesValid
      ? "Say who belongs in it"
      : previewLoading || matching === undefined
        ? previewError
          ? "Couldn't count who matches"
          : "Counting who matches…"
        : `${matching.toLocaleString()} ${matching === 1 ? "person matches" : "people match"}`

  return (
    <DetailPane
      header={
        <DetailHeader
          back={segment ? `/dashboard/segments/${segment.id}` : "/dashboard/segments"}
          backLabel={segment ? "Back to the segment" : "Back to segments"}
          title={isEdit ? "Edit segment" : "New segment"}
          line={headline}
          actions={
            <Button className="h-11 shrink-0 sm:h-10" onClick={handleSave} disabled={!canSave || isSaving}>
              {isSaving && <Loader2 className="animate-spin" />}
              {isEdit ? "Save changes" : "Create segment"}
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
      <DetailSection title="Details">
        <div className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="segment-name">Name</Label>
            <Input
              id="segment-name"
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VIPs in Pune"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="segment-description">Description (optional)</Label>
            <Input
              id="segment-description"
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="High-value customers in Pune, active recently"
            />
          </div>

          <div className="grid gap-2">
            <Label>Kind</Label>
            {isEdit ? (
              <p className="text-sm text-muted-foreground">
                {isStatic ? "Fixed list" : "Rules-based"}: a segment&apos;s kind can&apos;t be changed after it&apos;s created.
              </p>
            ) : (
              <>
                <Tabs value={segmentType} onValueChange={(v) => setSegmentType(v as SegmentType)}>
                  <TabsList>
                    <TabsTrigger value="dynamic">Rules-based</TabsTrigger>
                    <TabsTrigger value="static">Fixed list</TabsTrigger>
                  </TabsList>
                </Tabs>
                <p className="text-xs text-muted-foreground">
                  {isStatic
                    ? "You pick the contacts. Membership only changes when you add or remove someone."
                    : "Membership is re-evaluated every time the segment is used, so it keeps up as contacts change."}
                </p>
              </>
            )}
          </div>
        </div>
      </DetailSection>

      {isStatic && !isEdit && (
        <DetailSection
          title="Contacts"
          description="Pick who starts on this list, or save it empty. You can add or remove people afterwards from the segment page."
        >
          <ContactPicker accountId={accountId} selectedIds={memberIds} onChange={setMemberIds} />
        </DetailSection>
      )}

      <DetailSection
        className={isStatic ? "hidden" : undefined}
        title="Conditions"
        description="Group conditions to mix AND and OR: “(A and B) or C”."
      >
        <div className="space-y-3">
          <datalist id="segment-attr-keys">
            {attributeKeys.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>

          <AiSegmentPrompt accountId={accountId} onApply={applyAiRules} onUndo={undoAiRules} canUndo={aiUndo != null} />

          <RuleGroupEditor
            group={rootGroup}
            onChange={updateRootGroup}
            options={{ attributeKeys, knownTags, campaigns, ads, adsKnown: !!adsData }}
            serverError={serverRowError?.message ?? null}
          />

          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1">
              {ruleErrors.slice(0, 3).map((message) => (
                <p key={message} className="text-xs text-destructive">
                  {message}
                </p>
              ))}
            </div>
            <Badge variant="outline" className="shrink-0">
              {countConditions(rootGroup)}/{MAX_TOTAL_CONDITIONS} conditions
            </Badge>
          </div>
        </div>
      </DetailSection>

      {!isStatic && (
        <DetailSection title="Who matches" description="Counted live. Nothing is saved yet.">
          {!rulesValid ? (
            <p className="text-sm text-muted-foreground">Complete every condition to see who matches.</p>
          ) : previewError ? (
            <p className="text-sm text-destructive">{previewError}</p>
          ) : (
            <>
              {/* The rule in words, above the people it finds. */}
              {ruleSentence && (
                <p className="text-sm leading-relaxed">
                  <span className="text-muted-foreground">Contacts who </span>
                  <span className="font-medium">{ruleSentence}</span>
                </p>
              )}
              {previewLoading || !preview ? (
                <ListSkeleton label="Finding who matches" />
              ) : preview.total === 0 ? (
                <EmptyState
                  plain
                  icon={SearchX}
                  title="Nobody matches yet"
                  description="No contact meets all of these conditions. Loosen one, or switch the group to match any of them."
                />
              ) : (
                <>
                  <ul aria-label="Some of who matches" className="mt-2 divide-y divide-border-subtle">
                    {preview.sample.map((contact) => (
                      <PersonRow key={contact.id} contact={contact} />
                    ))}
                  </ul>
                  {preview.total > preview.sample.length && (
                    <p className="mt-3 text-xs text-muted-foreground">
                      Showing {preview.sample.length} of {preview.total.toLocaleString()}.
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </DetailSection>
      )}
    </DetailPane>
  )
}
