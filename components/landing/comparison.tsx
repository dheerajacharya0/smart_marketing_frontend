import { COMPETITORS, CONVERSZIO, formatInr, markupPercent, monthlyTotal } from "@/lib/savings"

const MESSAGES = 10_000

/** "lowest to highest" across the other tools, or one value when they print the same. */
function range(values: number[], show: (n: number) => string): string {
  const [low, high] = [show(Math.min(...values)), show(Math.max(...values))]
  return low === high ? low : `${low} to ${high}`
}

const percent = (n: number) => `${n}%`

/** Converszio next to other tools at one fixed volume: three rows, nothing to fill in. */
export function PriceComparison() {
  const rows = [
    {
      label: "Monthly plan",
      us: formatInr(CONVERSZIO.plan),
      them: range(COMPETITORS.map((c) => c.plan), formatInr),
    },
    {
      label: "Added on top of Meta's price",
      us: percent(markupPercent(CONVERSZIO)),
      them: range(COMPETITORS.map(markupPercent), percent),
    },
    {
      label: `Total for ${MESSAGES.toLocaleString("en-IN")} marketing messages`,
      us: formatInr(monthlyTotal(CONVERSZIO, MESSAGES)),
      them: range(COMPETITORS.map((c) => monthlyTotal(c, MESSAGES)), formatInr),
      total: true,
    },
  ]

  return (
    <div className="mx-auto max-w-3xl overflow-hidden rounded-3xl border border-lp-line bg-lp-elev">
      <table className="w-full table-fixed text-left">
        <caption className="sr-only">Monthly cost with Converszio and with other WhatsApp tools</caption>
        <thead>
          <tr className="align-bottom text-sm">
            <td className="w-[36%] px-4 py-4 sm:px-6" />
            <th scope="col" className="bg-lp-accent-soft px-3 py-4 font-semibold text-lp-accent sm:px-6">
              Converszio
            </th>
            <th scope="col" className="px-3 py-4 font-semibold text-lp-muted sm:px-6">
              Other tools
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-lp-line">
              <th scope="row" className="px-4 py-4 text-sm font-medium text-lp-text sm:px-6 sm:text-[0.95rem]">
                {r.label}
              </th>
              <td
                className={`font-landing bg-lp-accent-soft px-3 py-4 font-bold tabular-nums text-lp-fg sm:px-6 ${r.total ? "text-xl sm:text-2xl" : "sm:text-lg"}`}
              >
                {r.us}
              </td>
              <td className={`px-3 py-4 tabular-nums text-lp-muted sm:px-6 ${r.total ? "font-semibold sm:text-lg" : ""}`}>{r.them}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
