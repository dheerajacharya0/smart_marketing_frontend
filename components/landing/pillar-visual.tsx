import { cn } from "@/lib/utils"

/** Example campaign: labelled as one, not a customer result. */
const FUNNEL = [
  { label: "Sent", value: 2400 },
  { label: "Delivered", value: 2352 },
  { label: "Read", value: 1896 },
  { label: "Replied", value: 408 },
]

const SEGMENT = new Set([1, 3, 4, 8, 9, 11, 14, 16])

const number = new Intl.NumberFormat("en-IN")

/** Small still picture at the top of each pillar card. */
export function PillarVisual({ kind }: { kind: "reach" | "follow" | "clarity" }) {
  return (
    <div aria-hidden="true" className="flex h-32 flex-col justify-center rounded-2xl border border-lp-line bg-lp-elev px-5 text-xs">
      {kind === "reach" && (
        <div className="flex items-center justify-between gap-4">
          <div className="grid grid-cols-6 gap-2">
            {Array.from({ length: 18 }, (_, i) => (
              <span key={i} className={cn("size-3.5 rounded-full", SEGMENT.has(i) ? "bg-lp-accent" : "bg-lp-line-strong")} />
            ))}
          </div>
          <div className="shrink-0">
            <p className="font-semibold text-lp-fg">Repeat buyers</p>
            <p className="text-lp-muted">8 of 18 contacts</p>
          </div>
        </div>
      )}

      {kind === "follow" && (
        <ol className="space-y-1.5">
          {[
            ["Day 1", "Offer sent"],
            ["Day 2", "No reply: reminder sent"],
            ["Day 3", "Replied: follow-up stops"],
          ].map(([day, what]) => (
            <li key={day} className="flex gap-3">
              <span className="w-10 shrink-0 text-lp-muted">{day}</span>
              <span className="font-semibold text-lp-fg">{what}</span>
            </li>
          ))}
        </ol>
      )}

      {kind === "clarity" && (
        <div className="space-y-1.5">
          <p className="text-lp-muted">Example campaign</p>
          {FUNNEL.map((row) => (
            <div key={row.label} className="grid grid-cols-[3.75rem_1fr_2.5rem] items-center gap-2">
              <span className="text-lp-muted">{row.label}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-lp-line">
                <span className="block h-full rounded-full bg-lp-accent" style={{ width: `${(row.value / FUNNEL[0].value) * 100}%` }} />
              </span>
              <span className="text-right font-semibold tabular-nums text-lp-fg">{number.format(row.value)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
