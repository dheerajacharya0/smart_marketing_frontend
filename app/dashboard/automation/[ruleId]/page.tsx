"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { AlertTriangle, Loader2, MoreVertical, Pencil, Zap } from "lucide-react"
import { ChatScene, SceneIn, SceneNote, SceneOut, SceneTemplate, SceneWords } from "@/components/chat-scene"
import { DetailFacts, DetailHeader, DetailPane, DetailSection } from "@/components/detail-pane"
import { ListIcon } from "@/components/list-pane"
import { openGate } from "@/components/number-gates"
import { OnOffSection } from "@/components/on-off-section"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useAds, useFlows, useWhatsappPhoneNumbers, useWhatsappTemplates } from "@/hooks/use-queries"
import { useTeamMembers } from "@/hooks/use-team-members"
import { AD_PICKER_DAYS, adNameResolver } from "@/lib/ads"
import { describeAction, describeRuleCondition, describeTrigger, isCatchAll, shadowedBy } from "@/lib/automation-rules"
import type { AutomationAction, AutomationRule, AutomationTrigger } from "@/services/api"
import { ACTION_ICON, TRIGGER_ICON } from "../rule-look"
import { useRuleActions } from "../use-rule-actions"
import { useRules } from "../use-rules"

/** One rule: what sets it off and what it does, as the chat would show it. */
export default function RulePage() {
  const { ruleId } = useParams<{ ruleId: string }>()
  const { number, all, error, isFetching, refetch } = useRules()
  const accountId = number.active?.accountId
  const actions = useRuleActions(accountId)
  const rule = all?.find((r) => r.id === ruleId)
  const gate = openGate({
    number,
    // One made a moment ago may not be in the list yet.
    read: { data: rule, error: all ? null : error, loading: !all || isFetching, retry: refetch },
    thing: "rule",
    meanwhile: "It keeps running on incoming messages.",
    back: "/dashboard/automation",
    backLabel: "Back to rules",
    title: "Rule",
  })
  if (gate || !rule || !all || !accountId) return gate

  const blocker = shadowedBy(rule, all)[0]
  const conditions = rule.conditions?.conditions ?? []
  const busy = actions.busyId === rule.id

  return (
    <DetailPane
      header={
        <DetailHeader
          back="/dashboard/automation"
          backLabel="Back to rules"
          picture={<ListIcon icon={TRIGGER_ICON[rule.trigger.type] ?? Zap} className="h-10 w-10" />}
          title={rule.name}
          line={describeTrigger(rule.trigger)}
          actions={
            <>
              <Button className="h-11 shrink-0 px-3 sm:h-10 sm:px-4" asChild>
                <Link href={`/dashboard/automation/${rule.id}/edit`}>
                  <Pencil aria-hidden /> <span className="sr-only sm:not-sr-only">Edit</span>
                </Link>
              </Button>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="More for this rule" disabled={busy}>
                    {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <MoreVertical className="h-5 w-5" />}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-48">
                  {actions.menu(rule)}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />
      }
    >
      <RuleScene rule={rule} accountId={accountId} />

      {blocker && (
        <DetailSection className="py-3">
          <p className="flex items-start gap-2 text-sm text-warning">
            <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 break-words">
              Never runs: &ldquo;{blocker.name}&rdquo; answers every message before it. Give this one a lower priority number.
            </span>
          </p>
        </DetailSection>
      )}

      <OnOffSection
        on={rule.isActive}
        means={rule.isActive ? "It runs whenever this happens." : "It is kept, but never runs."}
        disabled={busy}
        onChange={(on) => actions.turn(rule, on)}
      />

      {conditions.length > 0 && (
        <DetailSection
          title="Only if"
          description={conditions.length > 1 ? (rule.conditions?.combinator === "or" ? "Any one of these is enough." : "All of these must be true.") : undefined}
        >
          <ul className="divide-y divide-border-subtle text-sm">
            {conditions.map((c, i) => (
              <li key={i} className="break-words py-2.5 first:pt-0 last:pb-0">
                {describeRuleCondition(c)}
              </li>
            ))}
          </ul>
        </DetailSection>
      )}

      <RuleFacts rule={rule} all={all} accountId={accountId} />
      {actions.dialogs}
    </DetailPane>
  )
}

function RuleFacts({ rule, all, accountId }: { rule: AutomationRule; all: AutomationRule[]; accountId: string }) {
  const { data: numbers } = useWhatsappPhoneNumbers(accountId)
  const sender = numbers?.find((n) => n.phoneNumberId === rule.phoneNumberId)
  const same = all.filter((r) => r.phoneNumberId === rule.phoneNumberId).sort((a, b) => a.priority - b.priority)
  return (
    <DetailSection title="Details">
      <DetailFacts
        facts={[
          ["Number", sender?.displayPhoneNumber || sender?.verifiedName || "Not known"],
          ["Tried", same.length > 1 ? `${same.indexOf(rule) + 1} of ${same.length}` : "First"],
          ["Priority", rule.priority],
        ]}
      />
    </DetailSection>
  )
}

function RuleScene({ rule, accountId }: { rule: AutomationRule; accountId: string }) {
  const does = (type: AutomationAction["type"]) => rule.actions.some((a) => a.type === type)
  const { data: templates } = useWhatsappTemplates(does("send_template") ? accountId : null, rule.wabaId)
  const { data: flows } = useFlows(does("start_flow") ? accountId : null)
  const { assignees } = useTeamMembers(does("assign_agent") ? accountId : null)
  const names = {
    flows: Object.fromEntries((flows ?? []).map((f) => [f.id, f.name])),
    agents: Object.fromEntries(assignees.map((a) => [a.userId, a.name])),
  }

  return (
    <ChatScene label="What it does" off={!rule.isActive}>
      <When trigger={rule.trigger} accountId={accountId} />
      {rule.actions.map((action, i) => {
        if (action.type === "send_text") {
          return (
            <div key={i} className="contents">
              <SceneOut>{action.text}</SceneOut>
              {action.fallbackTemplate && (
                <SceneNote>After 24 hours of silence, the template {action.fallbackTemplate.templateName} goes instead</SceneNote>
              )}
            </div>
          )
        }
        if (action.type === "send_template") {
          return (
            <SceneTemplate
              key={i}
              name={action.templateName}
              language={action.templateLanguage}
              templates={templates}
              parameters={action.parameters}
              headerText={action.headerText}
            />
          )
        }
        return (
          <SceneNote key={i} icon={ACTION_ICON[action.type]}>
            {describeAction(action, names)}
          </SceneNote>
        )
      })}
    </ChatScene>
  )
}

function When({ trigger, accountId }: { trigger: AutomationTrigger; accountId: string }) {
  const adKeys = trigger.type === "ad_click" ? trigger.adKeys : []
  const { data: ads } = useAds(accountId, AD_PICKER_DAYS, adKeys.length > 0)
  if (trigger.type === "keyword") {
    return (
      <SceneIn>
        {isCatchAll(trigger) ? "Any message at all" : <SceneWords words={trigger.keywords} anywhere={trigger.matchType === "contains"} />}
      </SceneIn>
    )
  }
  const nameOf = adNameResolver(ads)
  const named = adKeys.map((key) => nameOf(key)).filter(Boolean)
  return (
    <SceneNote icon={TRIGGER_ICON[trigger.type]}>
      {describeTrigger(trigger)}
      {named.length > 0 && `: ${named.join(", ")}`}
    </SceneNote>
  )
}
