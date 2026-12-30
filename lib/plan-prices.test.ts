import { describe, expect, it } from "vitest"
import { chargePerPayment, monthlyPricesSentence, PLAN_PERIODS, planOffersJsonLd, PLANS } from "./plan-prices"
import { CONVERSZIO } from "./savings"

describe("public plan prices", () => {
  it("match what checkout charges per payment (backend plan-pricing.ts)", () => {
    const charges = PLANS.map((p) => [p.id, ...PLAN_PERIODS.map((x) => chargePerPayment(p, x.key))])
    expect(charges).toEqual([
      ["starter", 1499, 4047, 14388],
      ["growth", 2999, 8097, 28788],
      ["pro", 5999, 16197, 57588],
    ])
  })

  it("give the discount each period advertises", () => {
    for (const plan of PLANS) {
      for (const { key, discountPercent } of PLAN_PERIODS) {
        const off = (1 - plan.perMonth[key] / plan.perMonth.monthly) * 100
        expect(Math.round(off)).toBe(discountPercent)
      }
    }
  })

  it("is the same Starter price the comparison uses", () => {
    expect(CONVERSZIO.plan).toBe(PLANS[0].perMonth.monthly)
  })

  it("reads as a sentence", () => {
    expect(monthlyPricesSentence()).toBe("Starter ₹1,499, Growth ₹2,999 or Pro ₹5,999 a month")
  })

  it("offers search engines the same monthly prices", () => {
    expect(planOffersJsonLd().map((o) => [o.name, o.price, o.priceSpecification.price])).toEqual([
      ["Starter plan", 1499, 1499],
      ["Growth plan", 2999, 2999],
      ["Pro plan", 5999, 5999],
    ])
  })
})
