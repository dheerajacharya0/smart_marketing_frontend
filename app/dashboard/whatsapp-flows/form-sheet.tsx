import { CalendarDays, ChevronDown, Paperclip, Square, X } from "lucide-react"

import { formOutline, type FormOutline } from "@/lib/form-outline"
import type { WhatsappFlow } from "@/services/api"

const FIELD_ICON = { text: null, date: CalendarDays, choice: ChevronDown, tick: Square, file: Paperclip } as const
const SHOWN = 4

/** A form as it opens over a chat on the customer's phone, with the questions it really asks. */
export function FormSheet({ form }: { form: WhatsappFlow }) {
  const outline = formOutline(form.definition)
  return (
    <div className="relative flex h-80 flex-col justify-end overflow-hidden rounded-xl bg-muted px-4 pt-8 sm:px-6">
      <span aria-hidden className="doodle-wallpaper pointer-events-none absolute inset-0" />
      <div className="relative flex min-h-0 flex-1 flex-col rounded-t-xl bg-surface-2 px-4 pt-3 shadow-lg">
        <div className="flex items-center gap-3 border-b border-border-subtle pb-3">
          <X aria-hidden className="h-4 w-4 shrink-0 text-foreground-secondary" />
          <p className="truncate text-sm font-semibold">{outline?.title ?? form.name}</p>
        </div>
        {outline && outline.fields.length > 0 ? <Questions outline={outline} /> : <NoPreview hasDesign={!!outline} />}
      </div>
    </div>
  )
}

function Questions({ outline }: { outline: FormOutline }) {
  const more = outline.fields.length - SHOWN
  return (
    <>
      <ul className="flex-1 space-y-2 overflow-hidden py-3">
        {outline.fields.slice(0, SHOWN).map((f, i) => {
          const Icon = FIELD_ICON[f.kind]
          return (
            <li key={i} className="flex h-9 items-center justify-between gap-2 rounded-sm border border-border px-3 text-sm text-foreground-secondary">
              <span className="truncate">{f.label}</span>
              {Icon && <Icon aria-hidden className="h-4 w-4 shrink-0" />}
            </li>
          )
        })}
      </ul>
      <p className="mb-3 flex h-9 shrink-0 items-center justify-center rounded-full bg-whatsapp-dark px-3 text-sm font-medium text-stage-paper">
        <span className="truncate">{outline.button ?? "Continue"}</span>
      </p>
      {more > 0 && <span className="sr-only">and {more} more questions</span>}
    </>
  )
}

function NoPreview({ hasDesign }: { hasDesign: boolean }) {
  return (
    <p className="m-auto max-w-[24ch] pb-6 text-center text-sm text-foreground-secondary">
      {hasDesign ? "This form shows information and asks nothing." : "No design here yet. Open the form to add one."}
    </p>
  )
}
