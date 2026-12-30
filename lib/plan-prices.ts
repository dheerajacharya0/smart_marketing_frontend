/**
 * Plan prices and allowances shown on public pages (landing, FAQ, llms.txt).
 *
 * Mirrors backend-wb `src/billing/plan-pricing.ts` (what checkout charges) and
 * `src/entitlements/plan-limits.ts` (what each plan allows). Change them
 * together: a public page must never show a price checkout doesn't charge. The
 * dashboard's own plan page reads the backend directly, but that endpoint needs
 * a login, and the landing page is static.
 *
 * Rupees, before GST.
 */
export type PlanPeriod = "monthly" | "quarterly" | "yearly"

export const PLAN_PERIODS: { key: PlanPeriod; label: string; months: number; discountPercent: number; every: string }[] = [
  { key: "monthly", label: "Monthly", months: 1, discountPercent: 0, every: "every month" },
  { key: "quarterly", label: "Quarterly", months: 3, discountPercent: 10, every: "every 3 months" },
  { key: "yearly", label: "Yearly", months: 12, discountPercent: 20, every: "once a year" },
]

export interface PublicPlan {
  id: "starter" | "growth" | "pro"
  name: string
  blurb: string
  /** Rupees per month when paying for that period. */
  perMonth: Record<PlanPeriod, number>
  features: string[]
}

export const EXTRA_NUMBER_PER_MONTH = 999

export const PLANS: PublicPlan[] = [
  {
    id: "starter",
    name: "Starter",
    blurb: "For one business on one number.",
    perMonth: { monthly: 1499, quarterly: 1349, yearly: 1199 },
    features: [
      "1 WhatsApp number",
      "8 campaigns a month",
      "2 drip sequences and 2 chatbot journeys",
      "200 AI reply suggestions a month",
      "Email support",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    blurb: "For teams that follow up every day.",
    perMonth: { monthly: 2999, quarterly: 2699, yearly: 2399 },
    features: [
      "2 WhatsApp numbers",
      "20 campaigns a month",
      "10 drip sequences and 10 chatbot journeys",
      "1,000 AI auto-replies a month",
      "WhatsApp calling",
      "API and webhooks",
      "Priority email support",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    blurb: "For several numbers and high volume.",
    perMonth: { monthly: 5999, quarterly: 5399, yearly: 4799 },
    features: [
      "5 WhatsApp numbers",
      "Unlimited campaigns",
      "Unlimited drip sequences and chatbot journeys",
      "5,000 AI auto-replies a month",
      "WhatsApp calling",
      "API and webhooks",
      "Priority chat and an onboarding call",
    ],
  },
]

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`

/** What one payment comes to for a period, before GST. */
export function chargePerPayment(plan: PublicPlan, period: PlanPeriod): number {
  return plan.perMonth[period] * PLAN_PERIODS.find((p) => p.key === period)!.months
}

/** "Starter ₹1,499, Growth ₹2,999 or Pro ₹5,999 a month", for running text. */
export function monthlyPricesSentence(): string {
  const [starter, growth, pro] = PLANS.map((p) => `${p.name} ${rupees(p.perMonth.monthly)}`)
  return `${starter}, ${growth} or ${pro} a month`
}

/** schema.org offers. Must match the monthly prices the page shows first. */
export function planOffersJsonLd() {
  return PLANS.map((p) => ({
    "@type": "Offer",
    name: `${p.name} plan`,
    price: p.perMonth.monthly,
    priceCurrency: "INR",
    priceSpecification: {
      "@type": "UnitPriceSpecification",
      price: p.perMonth.monthly,
      priceCurrency: "INR",
      valueAddedTaxIncluded: false,
      referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "MON" },
    },
  }))
}
