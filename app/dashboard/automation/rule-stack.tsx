"use client"

import {
  AlertTriangle,
  Bot,
  Clock,
  CreditCard,
  FileText,
  Globe,
  MousePointerClick,
  Pencil,
  ShoppingBag,
  Tag,
  Target,
  Trash2,
  UserCheck,
  UserPlus,
  type LucideIcon,
} from "lucide-react"

import { RowMenu } from "@/components/open-list"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Switch } from "@/components/ui/switch"
import { describeAction, describeTrigger, isCatchAll, shadowedBy } from "@/lib/automation-rules"
import { cn } from "@/lib/utils"
import type { AutomationAction, AutomationRule, AutomationTrigger } from "@/services/api"

const TRIGGER_ICON: Record<Exclude<AutomationTrigger["type"], "keyword">, LucideIcon> = {
  button: MousePointerClick,
  new_contact: UserPlus,
  tag_added: Tag,
  no_reply: Clock,
  ad_click: Target,
  store_order: ShoppingBag,
  payment_received: CreditCard,
}

const ACTION_ICON: Record<Exclude<AutomationAction["type"], "send_text">, LucideIcon> = {
  send_template: FileText,
  add_tag: Tag,
  remove_tag: Tag,
  set_attribute: Pencil,
  assign_agent: UserCheck,
  start_flow: Bot,
  call_webhook: Globe,
  send_payment_link: CreditCard,
}

/**
 * Rules in the order they are tried, hung on the thread a message falls down.
 * Each one reads as what comes in and what goes out, as chat bubbles where it
 * is a message.
 */
export function RuleStack({
  rules,
  flowNames,
  agentNames,
  numberLabel,
  busyId,
  onToggle,
  onEdit,
  onDelete,
}: {
  /** Already sorted by priority. */
  rules: AutomationRule[]
  flowNames: Record<string, string>
  agentNames: Record<string, string>
  numberLabel: (phoneNumberId: string) => string
  busyId: string | null
  onToggle: (rule: AutomationRule, active: boolean) => void
  onEdit: (rule: AutomationRule) => void
  onDelete: (rule: AutomationRule) => void
}) {
  const manyNumbers = new Set(rules.map((r) => r.phoneNumberId)).size > 1
  return (
    <ol aria-label="Your rules, in the order they are tried">
      {rules.map((rule, i) => {
        const blocker = shadowedBy(rule, rules)[0]
        const conditions = rule.conditions?.conditions.length ?? 0
        return (
          <li key={rule.id} className="relative flex gap-4 pb-10 sm:gap-6">
            {i < rules.length - 1 && <Fall />}
            <span
              className={cn(
                "relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-semibold tabular-nums ring-4 ring-background",
                rule.isActive ? "bg-foreground text-background" : "border border-dashed border-border-strong bg-background text-foreground-secondary",
              )}
            >
              {i + 1}
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1 pt-1.5">
                  <h2 className="break-words text-lg leading-snug">{rule.name}</h2>
                  {(manyNumbers || conditions > 0) && (
                    <p className="text-sm text-foreground-secondary">
                      {[
                        manyNumbers && numberLabel(rule.phoneNumberId),
                        conditions > 0 && `Only if ${conditions} ${conditions === 1 ? "condition holds" : "conditions hold"}`,
                      ]
                        .filter(Boolean)
                        .join(". ")}
                    </p>
                  )}
                  {blocker && (
                    <p className="mt-1 flex items-start gap-1.5 text-sm text-warning">
                      <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                      Never runs: &ldquo;{blocker.name}&rdquo; answers every message before it.
                    </p>
                  )}
                </div>
                <label className="flex h-11 shrink-0 items-center gap-2.5 text-sm text-foreground-secondary">
                  <span className="max-sm:sr-only">{rule.isActive ? "On" : "Off"}</span>
                  <Switch checked={rule.isActive} aria-label={`${rule.name} is on`} onCheckedChange={(v) => onToggle(rule, v)} />
                </label>
                <RowMenu label={`Actions for ${rule.name}`} busy={busyId === rule.id}>
                  <DropdownMenuItem onSelect={() => onEdit(rule)}>
                    <Pencil /> Edit
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => onDelete(rule)}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </RowMenu>
              </div>

              <button
                type="button"
                onClick={() => onEdit(rule)}
                aria-label={`Edit ${rule.name}`}
                className={cn(
                  "focus-ring relative mt-3 grid w-full max-w-4xl gap-x-10 gap-y-3 overflow-hidden rounded-xl bg-muted p-4 text-left transition-shadow duration-fast ease-out-soft hover:shadow-md sm:grid-cols-2 sm:p-5",
                  !rule.isActive && "opacity-60",
                )}
              >
                <span aria-hidden className="doodle-wallpaper pointer-events-none absolute inset-0" />
                <span className="relative flex min-w-0 flex-col items-start">
                  <When trigger={rule.trigger} />
                </span>
                <span className="relative flex min-w-0 flex-col items-end gap-2">
                  {rule.actions.map((action, n) => (
                    <Then key={n} action={action} text={describeAction(action, { flows: flowNames, agents: agentNames })} />
                  ))}
                </span>
              </button>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

const NOTE = "inline-flex max-w-full items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm shadow-xs"

function When({ trigger }: { trigger: AutomationTrigger }) {
  if (trigger.type === "keyword") {
    return isCatchAll(trigger) ? (
      <span className="chat-bubble chat-bubble-in chat-bubble-tail text-sm">Any message at all</span>
    ) : (
      <>
        <span className="chat-bubble chat-bubble-in chat-bubble-tail text-sm">
          {trigger.matchType === "contains" && "… "}
          {trigger.keywords.map((word, i) => (
            <span key={word}>
              {i > 0 && <span className="text-foreground-secondary"> or </span>}
              <span className="font-semibold">{word}</span>
            </span>
          ))}
          {trigger.matchType === "contains" && " …"}
        </span>
        <span className="mt-1 px-1 text-xs text-foreground-secondary">
          {trigger.matchType === "contains" ? "Anywhere in their message" : "Their whole message"}
        </span>
      </>
    )
  }
  const Icon = TRIGGER_ICON[trigger.type]
  return (
    <span className={NOTE}>
      <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <span className="min-w-0 break-words">{describeTrigger(trigger)}</span>
    </span>
  )
}

function Then({ action, text }: { action: AutomationAction; text: string }) {
  if (action.type === "send_text") {
    return (
      <>
        <span className="chat-bubble chat-bubble-out chat-bubble-tail line-clamp-4 whitespace-pre-wrap text-sm">{action.text}</span>
        {action.fallbackTemplate && (
          <span className="px-1 text-right text-xs text-foreground-secondary">
            After 24 hours: template {action.fallbackTemplate.templateName}
          </span>
        )}
      </>
    )
  }
  const Icon = ACTION_ICON[action.type]
  return (
    <span className={NOTE}>
      <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-success" />
      <span className="min-w-0 break-words">{text}</span>
    </span>
  )
}

/** The stretch a message falls when a rule doesn't match. */
function Fall() {
  return (
    <svg viewBox="0 0 40 100" preserveAspectRatio="none" aria-hidden fill="none" className="stream absolute left-0 top-5 h-full w-10">
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          d={`M${16 + i * 2},0 C${28 - i * 4},30 ${12 + i * 4},70 ${16 + i * 2},100`}
          vectorEffect="non-scaling-stroke"
          strokeWidth={1.3}
          style={{ stroke: `var(--stream-${(i % 3) + 1})`, opacity: 0.95 - i * 0.12 }}
        />
      ))}
    </svg>
  )
}
