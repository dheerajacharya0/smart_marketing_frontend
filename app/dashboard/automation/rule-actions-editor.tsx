"use client"

import { ArrowDown, ArrowUp, Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { AutomationAction, Flow, WhatsappTemplate } from "@/services/api"
import type { TeamAssignee } from "@/hooks/use-team-members"
import {
  ACTIONS_MAX,
  ACTION_LABELS,
  ACTION_TYPES,
  PAYMENT_AMOUNT_MAX,
  PAYMENT_BUTTON_MAX,
  PAYMENT_DESCRIPTION_MAX,
  PAYMENT_EXPIRY_HOURS_MAX,
  PAYMENT_MESSAGE_MAX,
  SEND_TEXT_MAX,
  TAG_MAX,
  defaultAction,
  type AutomationActionType,
  type RuleIssue,
} from "@/lib/automation-rules"
import { StrayBlanks } from "@/components/stray-blanks"
import { TemplateActionFields } from "./template-action-fields"

/** A rule that can't start its chatbot does nothing, and says so nowhere else. */
function StartFlowProblem({ flowId, flows }: { flowId: string; flows: Flow[] }) {
  const flow = flows.find((f) => f.id === flowId)
  // None at all may also mean they aren't read yet.
  if (!flowId || flows.length === 0 || flow?.isActive) return null
  return (
    <p className="text-xs text-warning">
      {flow
        ? "This chatbot is off, so nothing starts until you turn it on."
        : "The chatbot picked before was deleted, or belongs to another number. Pick one, or nothing starts."}
    </p>
  )
}

/**
 * "Then do this" — an ordered list, run top to bottom.
 *
 * Order is meaningful and each action is independently fallible server-side: one
 * failing action doesn't abort the rest, so "tag then reply" still tags when the
 * reply fails. That's why the rows move rather than sort themselves.
 *
 * The `automation-known-tags` / `automation-attribute-keys` datalists the inputs
 * suggest from are rendered once by the page — an id has to be unique in the
 * document, and the conditions editor suggests from the same two lists.
 */
export function RuleActionsEditor({
  actions,
  onChange,
  issues,
  templates,
  allTemplates,
  onReloadTemplates,
  flows,
  agents,
  flowsKnown = true,
  agentsKnown = true,
  accountId = null,
  phoneNumberId = null,
  attributeKeys = [],
  paymentsConnected = false,
}: {
  actions: AutomationAction[]
  onChange: (actions: AutomationAction[]) => void
  issues: RuleIssue[]
  templates: WhatsappTemplate[]
  /** Every status, for the empty state's review/rejected counts; null while loading. */
  allTemplates?: WhatsappTemplate[] | null
  /** Set when the templates could not be loaded. */
  onReloadTemplates?: () => void
  /** False while the list is loading or after it failed: "none yet" would be a guess. */
  flowsKnown?: boolean
  agentsKnown?: boolean
  flows: Flow[]
  agents: TeamAssignee[]
  /** For uploading a template's header image/video/document. */
  accountId?: string | null
  phoneNumberId?: string | null
  /** Contact attribute keys, for the template values' token menu. */
  attributeKeys?: string[]
  /** Razorpay is connected, so "Send a payment link" can work. */
  paymentsConnected?: boolean
}) {
  const listIssues = issues.filter((i) => i.index === undefined).map((i) => i.message)
  const rowIssue = (index: number) => issues.find((i) => i.index === index)?.message

  const update = (index: number, action: AutomationAction) => {
    const next = [...actions]
    next[index] = action
    onChange(next)
  }

  const remove = (index: number) => onChange(actions.filter((_, i) => i !== index))

  const move = (index: number, delta: number) => {
    const target = index + delta
    if (target < 0 || target >= actions.length) return
    const next = [...actions]
    const [row] = next.splice(index, 1)
    next.splice(target, 0, row)
    onChange(next)
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label>Then do this</Label>
        <span className="text-xs text-muted-foreground">
          {actions.length}/{ACTIONS_MAX} · runs in order
        </span>
      </div>

      {actions.map((action, index) => (
        <div key={index} className="space-y-2 rounded-md bg-muted/40 p-2">
          <div className="flex items-center gap-2">
            <span className="w-5 text-center text-xs text-muted-foreground">{index + 1}</span>
            <Select
              value={action.type}
              onValueChange={(v) => update(index, defaultAction(v as AutomationActionType))}
            >
              <SelectTrigger className="min-w-0 flex-1" aria-label={`Action ${index + 1}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACTION_TYPES.filter(
                  // Offered once Razorpay is connected; a row already on it keeps it.
                  (type) => type !== "send_payment_link" || paymentsConnected || action.type === type
                ).map((type) => (
                  <SelectItem key={type} value={type}>
                    {ACTION_LABELS[type]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-9 shrink-0 sm:h-9"
              aria-label={`Move action ${index + 1} up`}
              disabled={index === 0}
              onClick={() => move(index, -1)}
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-9 shrink-0 sm:h-9"
              aria-label={`Move action ${index + 1} down`}
              disabled={index === actions.length - 1}
              onClick={() => move(index, 1)}
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-9 shrink-0 sm:h-9"
              aria-label={`Remove action ${index + 1}`}
              onClick={() => remove(index)}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>

          {action.type === "send_text" && (
            <>
              <Textarea
                value={action.text}
                maxLength={SEND_TEXT_MAX}
                onChange={(e) => update(index, { ...action, text: e.target.value })}
                placeholder="Thanks for reaching out! We're open 9am–8pm, Mon–Sat."
              />
              <StrayBlanks text={action.text} />
              <p className="text-xs text-muted-foreground">
                Use {"{{name}}"}, {"{{waId}}"} or {"{{attributes.city}}"} to personalise. Only works
                inside the 24-hour window.
              </p>
              <div className="flex items-center gap-2">
                <Switch
                  id={`action-${index}-fallback`}
                  checked={!!action.fallbackTemplate}
                  onCheckedChange={(on) => {
                    if (on) {
                      update(index, { ...action, fallbackTemplate: { templateName: "", templateLanguage: "" } })
                    } else {
                      update(index, { type: "send_text", text: action.text })
                    }
                  }}
                />
                <Label htmlFor={`action-${index}-fallback`} className="text-xs font-normal">
                  If the 24-hour window has closed, send a template instead
                </Label>
              </div>
              {action.fallbackTemplate && (
                <div className="space-y-2 border-l-2 pl-3">
                  <TemplateActionFields
                    value={action.fallbackTemplate}
                    onChange={(fallbackTemplate) => update(index, { ...action, fallbackTemplate })}
                    templates={templates}
                    allTemplates={allTemplates}
                    onReloadTemplates={onReloadTemplates}
                    accountId={accountId}
                    phoneNumberId={phoneNumberId}
                    attributeKeys={attributeKeys}
                    idPrefix={`action-${index}-fallback`}
                  />
                </div>
              )}
            </>
          )}

          {action.type === "send_template" && (
            <TemplateActionFields
              value={action}
              onChange={(fields) => update(index, { ...fields, type: "send_template" })}
              templates={templates}
              allTemplates={allTemplates}
                    onReloadTemplates={onReloadTemplates}
              accountId={accountId}
              phoneNumberId={phoneNumberId}
              attributeKeys={attributeKeys}
              idPrefix={`action-${index}`}
            />
          )}

          {(action.type === "add_tag" || action.type === "remove_tag") && (
            <Input
              list="automation-known-tags"
              value={action.tag}
              maxLength={TAG_MAX}
              onChange={(e) => update(index, { ...action, tag: e.target.value })}
              placeholder="vip"
            />
          )}

          {action.type === "set_attribute" && (
            <div className="flex gap-2">
              <Input
                className="w-40"
                list="automation-attribute-keys"
                value={action.key}
                onChange={(e) => update(index, { ...action, key: e.target.value })}
                placeholder="stage"
              />
              <Input
                className="flex-1"
                value={action.value}
                onChange={(e) => update(index, { ...action, value: e.target.value })}
                placeholder="lead"
              />
            </div>
          )}

          {action.type === "assign_agent" && (
            <Select
              value={action.agentUserId}
              onValueChange={(userId) => {
                const agent = agents.find((a) => a.userId === userId)
                update(index, { ...action, agentUserId: userId, agentName: agent?.name })
              }}
            >
              <SelectTrigger aria-label="Teammate">
                <SelectValue placeholder={agents.length || !agentsKnown ? "Pick a teammate" : "No teammates yet"} />
              </SelectTrigger>
              <SelectContent>
                {agents.map((a) => (
                  <SelectItem key={a.userId} value={a.userId}>
                    {a.name} ({a.role})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {action.type === "start_flow" && (
            <>
              <Select
                value={action.flowId}
                onValueChange={(flowId) => update(index, { ...action, flowId })}
              >
                <SelectTrigger aria-label="Chatbot">
                  <SelectValue placeholder={flows.length || !flowsKnown ? "Pick a chatbot" : "No chatbots built yet"} />
                </SelectTrigger>
                <SelectContent>
                  {flows.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <StartFlowProblem flowId={action.flowId} flows={flows} />
              <p className="text-xs text-muted-foreground">
                Use this when the rule needs to ask a question and branch on the answer. That lives
                in the chatbot builder, not here.
              </p>
            </>
          )}

          {action.type === "call_webhook" && (
            <>
              <Input
                value={action.url}
                onChange={(e) => update(index, { ...action, url: e.target.value })}
                placeholder="https://example.com/hooks/whatsapp"
              />
              <div className="flex items-center justify-between rounded-md border p-2">
                <span className="text-sm">Include the contact&apos;s details</span>
                <Switch
                  checked={action.includeContact !== false}
                  onCheckedChange={(v) => update(index, { ...action, includeContact: v })}
                />
              </div>
            </>
          )}

          {action.type === "send_payment_link" && (
            <>
              <div className="flex gap-2">
                <div className="grid w-36 gap-1">
                  <Label htmlFor={`action-${index}-amount`} className="text-xs">
                    Amount (₹)
                  </Label>
                  <Input
                    id={`action-${index}-amount`}
                    inputMode="decimal"
                    value={action.amount}
                    maxLength={PAYMENT_AMOUNT_MAX}
                    onChange={(e) => update(index, { ...action, amount: e.target.value })}
                    placeholder="499"
                  />
                </div>
                <div className="grid flex-1 gap-1">
                  <Label htmlFor={`action-${index}-description`} className="text-xs">
                    What it&apos;s for
                  </Label>
                  <Input
                    id={`action-${index}-description`}
                    value={action.description}
                    maxLength={PAYMENT_DESCRIPTION_MAX}
                    onChange={(e) => update(index, { ...action, description: e.target.value })}
                    placeholder="Consultation fee"
                  />
                </div>
              </div>
              <Textarea
                value={action.message ?? ""}
                maxLength={PAYMENT_MESSAGE_MAX}
                onChange={(e) => update(index, { ...action, message: e.target.value || undefined })}
                placeholder="Message above the button (optional). Default: Payment request: ₹499.00 and the description."
              />
              <div className="flex gap-2">
                <div className="grid flex-1 gap-1">
                  <Label htmlFor={`action-${index}-button`} className="text-xs">
                    Button text
                  </Label>
                  <Input
                    id={`action-${index}-button`}
                    value={action.buttonText ?? ""}
                    maxLength={PAYMENT_BUTTON_MAX}
                    onChange={(e) => update(index, { ...action, buttonText: e.target.value || undefined })}
                    placeholder="Pay now"
                  />
                </div>
                <div className="grid w-40 gap-1">
                  <Label htmlFor={`action-${index}-expiry`} className="text-xs">
                    Expires after (hours)
                  </Label>
                  <Input
                    id={`action-${index}-expiry`}
                    type="number"
                    min={1}
                    max={PAYMENT_EXPIRY_HOURS_MAX}
                    value={action.expiresInHours ?? ""}
                    onChange={(e) =>
                      update(index, {
                        ...action,
                        expiresInHours: e.target.value ? Math.trunc(Number(e.target.value)) : undefined,
                      })
                    }
                    placeholder="Never"
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                A Razorpay link on your own account, sent as a button. The amount can be a contact
                field, like {"{{attributes.amount_due}}"}. Only works inside the 24-hour window. Once
                paid, the sale shows in Revenue.
              </p>
            </>
          )}

          {action.type === "send_payment_link" && <StrayBlanks text={`${action.amount} ${action.description} ${action.message ?? ""}`} />}
          {rowIssue(index) && <p className="text-xs text-destructive">{rowIssue(index)}</p>}
        </div>
      ))}

      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={actions.length >= ACTIONS_MAX}
        onClick={() => onChange([...actions, defaultAction("send_text")])}
      >
        <Plus className="mr-2 h-3.5 w-3.5" /> Add action
      </Button>

      {listIssues.map((message) => (
        <p key={message} className="text-xs text-destructive">
          {message}
        </p>
      ))}
    </div>
  )
}
