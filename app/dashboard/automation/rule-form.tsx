"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronDown, Loader2 } from "lucide-react"
import { toast } from "react-hot-toast"
import { DetailHeader, DetailPane, DetailSection } from "@/components/detail-pane"
import { DraftNote } from "@/components/draft-note"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useFormDraft, useKeepForm } from "@/hooks/use-form-draft"
import {
  queryKeys,
  useContactAttributeKeys,
  useContactTags,
  useFlows,
  useRazorpayConnection,
  useWhatsappPhoneNumbers,
  useWhatsappTemplates,
} from "@/hooks/use-queries"
import { useStillHere } from "@/hooks/use-still-here"
import { useTeamMembers } from "@/hooks/use-team-members"
import { forActiveNumber } from "@/lib/active-number-scope"
import {
  NAME_MAX,
  PRIORITY_MAX,
  PRIORITY_MIN,
  defaultAction,
  defaultTrigger,
  normalizeConditions,
  tidyRule,
  validateRule,
  type RuleIssue,
} from "@/lib/automation-rules"
import { getErrorMessage } from "@/lib/errors"
import { ruleDraftId } from "@/lib/form-drafts"
import {
  createAutomationRule,
  updateAutomationRule,
  type AutomationAction,
  type AutomationConditions,
  type AutomationRule,
  type AutomationRuleDetails,
  type AutomationTrigger,
  type WhatsappContext,
} from "@/services/api"
import { RuleActionsEditor } from "./rule-actions-editor"
import { RuleConditionsEditor } from "./rule-conditions-editor"
import { RuleTriggerEditor } from "./rule-trigger-editor"

interface Form {
  phoneNumberId: string
  name: string
  trigger: AutomationTrigger
  conditions: AutomationConditions | null
  actions: AutomationAction[]
  isActive: boolean
  priority: number
}

interface Props {
  context: WhatsappContext
  /** Left out for a new one. */
  rule?: AutomationRule
}

function formOf(rule: AutomationRule | undefined, phoneNumberId: string): Form {
  return {
    phoneNumberId: rule?.phoneNumberId ?? phoneNumberId,
    name: rule?.name ?? "",
    trigger: rule?.trigger ?? defaultTrigger("keyword"),
    conditions: rule?.conditions ?? null,
    actions: rule?.actions ?? [defaultAction("send_text")],
    isActive: rule?.isActive ?? true,
    priority: rule?.priority ?? 0,
  }
}

export function RuleForm(props: Props) {
  const [discarded, setDiscarded] = useState(0)
  return <Builder key={discarded} {...props} onDiscarded={() => setDiscarded((n) => n + 1)} />
}

function Builder({ context, rule, onDiscarded }: Props & { onDiscarded: () => void }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const stillHere = useStillHere()
  const { accountId } = context

  const base = formOf(rule, context.phoneNumberId)
  const kept = useFormDraft(ruleDraftId(context.phoneNumberId, rule?.id), base)
  const [form, setForm] = useState<Form>(kept.saved ?? base)
  useKeepForm(kept, form)
  const change = (part: Partial<Form>) => setForm((now) => ({ ...now, ...part }))
  const [showIssues, setShowIssues] = useState(false)
  const [saving, setSaving] = useState(false)

  const { data: allNumbers } = useWhatsappPhoneNumbers(accountId)
  const numbers = (Array.isArray(allNumbers) ? allNumbers : []).filter((n) => n.status === "registered")
  // Templates are approved per WABA, and a rule sends from its own number,
  // which need not be the active one. Offer the templates of the number the
  // rule is set to, or one from another WABA would be rejected by Meta.
  const wabaId =
    numbers.find((n) => n.phoneNumberId === form.phoneNumberId)?.wabaId ??
    (form.phoneNumberId === rule?.phoneNumberId ? rule.wabaId : context.wabaId)
  const { data: allTemplates, isError: templatesFailed, refetch: reloadTemplates } = useWhatsappTemplates(accountId, wabaId)
  const templates = useMemo(
    () => (Array.isArray(allTemplates) ? allTemplates.filter((t) => t.status === "APPROVED") : []),
    [allTemplates],
  )
  // Everything else offered as a choice. A failed read costs a suggestion
  // list, never the ability to save a rule.
  const { data: flows } = useFlows(accountId)
  const { data: attributeKeys } = useContactAttributeKeys(accountId)
  const { data: tags } = useContactTags(accountId)
  const { assignees, loading: teamLoading, error: teamError } = useTeamMembers(accountId)
  const paymentsConnected = useRazorpayConnection(accountId).data?.connected === true

  const issues: RuleIssue[] = useMemo(() => validateRule(form, templates), [form, templates])
  const issuesFor = (field: RuleIssue["field"]) => (showIssues ? issues.filter((i) => i.field === field) : [])

  const save = async () => {
    if (issues.length > 0) {
      setShowIssues(true)
      toast.error(issues[0].message)
      return
    }
    const details: AutomationRuleDetails = tidyRule({
      accountId,
      wabaId,
      phoneNumberId: form.phoneNumberId,
      name: form.name.trim(),
      trigger: form.trigger,
      conditions: normalizeConditions(form.conditions),
      actions: form.actions,
      isActive: form.isActive,
      priority: form.priority,
    })
    setSaving(true)
    try {
      const saved = rule ? await updateAutomationRule(rule.id, details) : await createAutomationRule(details)
      toast.success(rule ? "Rule updated" : "Rule created")
      kept.forget(form)
      // Shown as saved at once: its page reads it from the list.
      queryClient.setQueryData<AutomationRule[]>(queryKeys.automationRules(accountId), (list) =>
        Array.isArray(list) ? [...list.filter((r) => r.id !== saved.id), { ...details, ...saved }] : list,
      )
      void queryClient.invalidateQueries({ queryKey: queryKeys.automationRules(accountId) })
      if (stillHere()) router.push(`/dashboard/automation/${saved.id}`)
    } catch (err) {
      // Only now: once it is saved, the button stays off until the next page is there.
      setSaving(false)
      toast.error(getErrorMessage(err) || "Failed to save rule")
    }
  }

  // Whether the folded section holds anything, and how to say so while it is
  // shut: a fold that hides settings already in effect is worse than no fold.
  const conditionCount = form.conditions?.conditions.length ?? 0
  const tuning = [
    conditionCount > 0 && `${conditionCount} condition${conditionCount === 1 ? "" : "s"}`,
    form.priority !== 0 && `priority ${form.priority}`,
  ].filter(Boolean)

  return (
    <DetailPane
      header={
        <DetailHeader
          back={rule ? `/dashboard/automation/${rule.id}` : "/dashboard/automation"}
          backLabel={rule ? "Back to the rule" : "Back to rules"}
          title={rule ? "Edit rule" : "New rule"}
          line="One trigger, then what to do"
          actions={
            <Button className="h-11 shrink-0 sm:h-10" onClick={save} disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              {rule ? "Save changes" : "Create rule"}
            </Button>
          }
        />
      }
    >
      {kept.saved && (
        <DraftNote
          outdated={!!rule && kept.outdated}
          onDiscard={() => {
            kept.discard()
            onDiscarded()
          }}
        />
      )}

      <DetailSection>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid content-start gap-2">
            <Label htmlFor="rule-name">Name</Label>
            <Input
              id="rule-name"
              value={form.name}
              maxLength={NAME_MAX}
              onChange={(e) => change({ name: e.target.value })}
              placeholder="Opening hours auto-reply"
            />
            <Issues of={issuesFor("name")} />
          </div>
          <div className="grid content-start gap-2">
            <Label htmlFor="rule-number">Phone number</Label>
            <Select value={form.phoneNumberId} onValueChange={(phoneNumberId) => change({ phoneNumberId })}>
              <SelectTrigger id="rule-number">
                <SelectValue placeholder="Select a phone number" />
              </SelectTrigger>
              <SelectContent>
                {(numbers.length > 0 ? numbers : [context]).map((n) => (
                  <SelectItem key={n.phoneNumberId} value={n.phoneNumberId}>
                    {n.displayPhoneNumber || n.phoneNumberId}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Issues of={issuesFor("phoneNumberId")} />
          </div>
        </div>
      </DetailSection>

      <DetailSection>
        <RuleTriggerEditor
          accountId={accountId}
          trigger={form.trigger}
          onChange={(trigger) => change({ trigger })}
          issues={issuesFor("trigger").map((i) => i.message)}
          paymentsConnected={paymentsConnected}
        />
      </DetailSection>

      <DetailSection>
        <RuleActionsEditor
          actions={form.actions}
          onChange={(actions) => change({ actions })}
          issues={issuesFor("actions")}
          templates={templates}
          allTemplates={Array.isArray(allTemplates) ? allTemplates : null}
          onReloadTemplates={templatesFailed && !allTemplates ? () => void reloadTemplates() : undefined}
          flows={forActiveNumber(Array.isArray(flows) ? flows : [], form.phoneNumberId)}
          agents={assignees}
          flowsKnown={!!flows}
          agentsKnown={!teamLoading && !teamError}
          accountId={accountId}
          phoneNumberId={form.phoneNumberId}
          attributeKeys={Array.isArray(attributeKeys) ? attributeKeys : []}
          paymentsConnected={paymentsConnected}
        />
      </DetailSection>

      <DetailSection className="py-3">
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
          <span>
            <span className="block text-base">On</span>
            <span className="block text-sm text-foreground-secondary">A rule that is off is kept but never runs.</span>
          </span>
          <Switch aria-label="On" checked={form.isActive} onCheckedChange={(isActive) => change({ isActive })} />
        </label>
      </DetailSection>

      {/* Optional. Asking for conditions and a priority number before the first
          rule exists is what makes a screen like this feel like a config file. */}
      <DetailSection className="py-2">
        <Collapsible defaultOpen={tuning.length > 0}>
          <CollapsibleTrigger className="focus-ring group flex min-h-11 w-full items-center gap-3 rounded-md text-left">
            <span className="text-base">Fine-tuning</span>
            <span className="min-w-0 flex-1 truncate text-sm text-foreground-secondary">
              {tuning.join(", ") || "Conditions and priority"}
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-fast ease-out-soft group-data-[state=open]:rotate-180"
              aria-hidden
            />
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-4 pb-2 pt-3">
            <RuleConditionsEditor
              conditions={form.conditions}
              onChange={(conditions) => change({ conditions })}
              issues={issuesFor("conditions")}
            />
            <div className="grid gap-2">
              <Label htmlFor="rule-priority">Priority</Label>
              <Input
                id="rule-priority"
                type="number"
                min={PRIORITY_MIN}
                max={PRIORITY_MAX}
                value={form.priority}
                onChange={(e) => change({ priority: Math.trunc(Number(e.target.value)) })}
              />
              <p className="text-xs text-muted-foreground">
                Lower numbers are tried first, and only the first matching rule runs. Leave it at 0 unless two rules could
                match the same message.
              </p>
              <Issues of={issuesFor("priority")} />
            </div>
          </CollapsibleContent>
        </Collapsible>
      </DetailSection>

      {/* Shared by both editors: an id has to be unique per document. */}
      <datalist id="automation-known-tags">
        {(Array.isArray(tags) ? tags : []).map(({ tag }) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>
      <datalist id="automation-attribute-keys">
        {[...new Set(Array.isArray(attributeKeys) ? attributeKeys : [])].sort().map((key) => (
          <option key={key} value={key} />
        ))}
      </datalist>
    </DetailPane>
  )
}

function Issues({ of }: { of: RuleIssue[] }) {
  return of.map((i) => (
    <p key={i.message} className="text-xs text-destructive">
      {i.message}
    </p>
  ))
}
