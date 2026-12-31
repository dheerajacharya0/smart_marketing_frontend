"use client"

import { AITemplateGeneratorDialog } from "@/components/ai-template-generator-dialog"
import { cn } from "@/lib/utils"
import { useTemplates, type TemplateDraft } from "./templates-context"

const starter = (category: string, text: string, examples: string[]): TemplateDraft => ({
  category,
  components: [{ type: "BODY", text, example: { body_text: [examples] } }],
})

const STARTERS: readonly (readonly [string, TemplateDraft])[] = [
  [
    "Order confirmation",
    starter("UTILITY", "Hi {{1}}, your order #{{2}} is confirmed and will arrive by {{3}}.", ["Alex", "1234", "Friday"]),
  ],
  [
    "Appointment reminder",
    starter("UTILITY", "Hi {{1}}, this is a reminder for your appointment on {{2}} at {{3}}.", ["Alex", "Monday", "3 PM"]),
  ],
  [
    "Promo offer",
    starter("MARKETING", "Hi {{1}}, enjoy {{2}} off your next purchase! Use code {{3}} at checkout.", ["Alex", "20%", "SAVE20"]),
  ],
]

/** The quickest ways to something Meta will approve: a common one, or one the AI writes. */
export function TemplateStarters({ className }: { className?: string }) {
  const { accountId, wabaId, write } = useTemplates()
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <AITemplateGeneratorDialog accountId={accountId} wabaId={wabaId} onUseTemplate={write} />
      {STARTERS.map(([label, draft]) => (
        <button
          key={label}
          type="button"
          onClick={() => write(draft)}
          className="focus-ring inline-flex h-11 items-center rounded-full border border-border bg-card px-4 text-sm text-foreground-secondary transition-colors duration-fast ease-out-soft hover:bg-accent sm:h-9"
        >
          {label}
        </button>
      ))}
    </div>
  )
}
