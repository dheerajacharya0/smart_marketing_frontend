"use client"

import { Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { DripExitCondition } from "@/services/api"

type ExitConditionType = DripExitCondition["type"]

const MAX_CONDITIONS = 10

const LABELS: Record<ExitConditionType, string> = {
  reply: "They reply",
  button_click: "They tap a button",
  tag_added: "A label is added",
  tag_removed: "A label is removed",
}

function defaultCondition(type: ExitConditionType): DripExitCondition {
  switch (type) {
    case "reply":
      return { type: "reply" }
    case "button_click":
      return { type: "button_click" }
    case "tag_added":
      return { type: "tag_added", tag: "" }
    case "tag_removed":
      return { type: "tag_removed", tag: "" }
  }
}

/**
 * When to stop a sequence early.
 *
 * Empty is a real choice, not an unfinished one — some sequences (a 3-part
 * onboarding, say) are meant to run to the end regardless. But without any of
 * these, a nurture sequence keeps sending on schedule to someone who already
 * answered, which reads as a bot that isn't listening and bills for every step.
 */
export function ExitConditionsEditor({
  conditions,
  onChange,
  knownTags,
}: {
  conditions: DripExitCondition[]
  onChange: (conditions: DripExitCondition[]) => void
  knownTags: string[]
}) {
  const update = (index: number, condition: DripExitCondition) => {
    onChange(conditions.map((c, i) => (i === index ? condition : c)))
  }

  const remove = (index: number) => onChange(conditions.filter((_, i) => i !== index))

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {conditions.length === 0
          ? "Nothing stops it: every message goes out on time, even after they reply."
          : "They get no more messages as soon as one of these happens."}
      </p>

      {conditions.map((condition, index) => (
        <div key={index} className="flex flex-wrap items-start gap-2 rounded-md bg-muted/40 p-2">
          <Select
            value={condition.type}
            onValueChange={(v) => update(index, defaultCondition(v as ExitConditionType))}
          >
            <SelectTrigger className="min-w-0 flex-1 basis-40" aria-label={`Stop condition ${index + 1}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(LABELS) as ExitConditionType[]).map((type) => (
                <SelectItem key={type} value={type}>
                  {LABELS[type]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="order-last w-full">
            {condition.type === "button_click" && (
              <Input
                value={condition.buttonId ?? ""}
                maxLength={256}
                onChange={(e) =>
                  update(index, {
                    type: "button_click",
                    // Empty means any button, which is a different rule from a
                    // button literally called "" — so drop the key entirely.
                    // Trimmed on save: here it would make "Not now" impossible to type.
                    ...(e.target.value.trim() ? { buttonId: e.target.value } : {}),
                  })
                }
                aria-label="Button id"
                autoCapitalize="none"
                placeholder="Any button (or a specific button id)"
              />
            )}
            {(condition.type === "tag_added" || condition.type === "tag_removed") && (
              <Input
                list="drip-known-tags"
                value={condition.tag}
                maxLength={100}
                onChange={(e) => update(index, { type: condition.type, tag: e.target.value })}
                aria-label="Label"
                autoCapitalize="none"
                placeholder="vip"
              />
            )}
            {condition.type === "reply" && (
              <p className="text-xs text-muted-foreground">
                Any inbound message from them counts.
              </p>
            )}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0 sm:h-9 sm:w-9"
            aria-label={`Remove stop condition ${index + 1}`}
            onClick={() => remove(index)}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}

      <datalist id="drip-known-tags">
        {knownTags.map((tag) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>

      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={conditions.length >= MAX_CONDITIONS}
        onClick={() => onChange([...conditions, defaultCondition("reply")])}
      >
        <Plus className="mr-2 h-3.5 w-3.5" /> Add a stop condition
      </Button>
    </div>
  )
}
