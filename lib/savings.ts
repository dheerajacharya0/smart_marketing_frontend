import { PLANS } from "@/lib/plan-prices"

/** Meta's India rates per delivered message, in rupees, before GST. See lib/meta-pricing.ts. */
export const META_RATES_INR = {
  marketing: 0.8631,
  utility: 0.115,
  authentication: 0.115,
} as const

export type MessageCategory = keyof typeof META_RATES_INR

export interface Provider {
  name: string
  /** Rupees per month, before GST. */
  plan: number
  /** What one marketing message to India costs through this tool, before GST. */
  marketingRate: number
}

/** Starter, paid monthly. Meta bills messages directly at its own rate. */
export const CONVERSZIO: Provider = {
  name: "Converszio",
  plan: PLANS[0].perMonth.monthly,
  marketingRate: META_RATES_INR.marketing,
}

/** When the figures below were read from each tool's own pages. Shown on the page. */
export const COMPETITORS_CHECKED = "30 December 2026"

/**
 * Lowest paid WhatsApp plan at its monthly-billing price, and that plan's India
 * marketing rate, from each tool's own pages. The page names these tools, so
 * use published figures only, never estimates, and move COMPETITORS_CHECKED
 * when re-checking.
 */
export const COMPETITORS: Provider[] = [
  // wati.io/pricing (Growth) and its Growth INR rate card PDF, dated 1 Oct 2026.
  { name: "WATI", plan: 2999, marketingRate: 1.0357 },
  // aisensy.com/pricing (Basic).
  { name: "AiSensy", plan: 1500, marketingRate: 1.09 },
  // interakt.shop/pricing (Growth). Starter billed monthly is Instagram only.
  { name: "Interakt", plan: 2799, marketingRate: 0.958 },
  // gallabox.com/pricing (Basic, billed quarterly: no monthly billing) and docs.gallabox.com.
  { name: "Gallabox", plan: 2999, marketingRate: 0.9926 },
]

/** The plan plus a month's marketing messages. */
export function monthlyTotal(provider: Provider, messages: number): number {
  return provider.plan + messages * provider.marketingRate
}

/** What a tool adds on top of Meta's marketing rate, in whole percent. */
export function markupPercent(provider: Provider): number {
  return Math.round((provider.marketingRate / META_RATES_INR.marketing - 1) * 100)
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 })

export function formatInr(amount: number): string {
  return inr.format(Math.round(amount))
}
