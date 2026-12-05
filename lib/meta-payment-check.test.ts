import { beforeEach, describe, expect, it, vi } from "vitest"

const api = vi.hoisted(() => ({ checkMetaPayment: vi.fn(), confirmMetaPayment: vi.fn() }))
vi.mock("@/services/api", () => api)

import { checkMetaPaymentNow } from "@/lib/meta-payment-check"

beforeEach(() => {
  api.checkMetaPayment.mockReset()
  api.confirmMetaPayment.mockReset()
})

describe("checkMetaPaymentNow", () => {
  it("uses Meta's answer when it has one", async () => {
    api.checkMetaPayment.mockResolvedValue({ hasPaymentMethod: true, basis: "health", evidenceAt: "x" })
    expect((await checkMetaPaymentNow("acc-1")).basis).toBe("health")
    expect(api.confirmMetaPayment).not.toHaveBeenCalled()
  })

  // Meta says no: the customer's word must not override it.
  it("never records the customer's word over Meta's no", async () => {
    api.checkMetaPayment.mockResolvedValue({ hasPaymentMethod: false, basis: "health", evidenceAt: "x" })
    expect((await checkMetaPaymentNow("acc-1")).hasPaymentMethod).toBe(false)
    expect(api.confirmMetaPayment).not.toHaveBeenCalled()
  })

  it("falls back to the customer's word only when Meta can't be asked", async () => {
    api.checkMetaPayment.mockResolvedValue({ hasPaymentMethod: null, basis: "none", evidenceAt: null })
    api.confirmMetaPayment.mockResolvedValue({ hasPaymentMethod: true, basis: "confirmed", evidenceAt: "x" })
    expect((await checkMetaPaymentNow("acc-1")).basis).toBe("confirmed")
  })

  // An old 131042 is a guess from past messages, not Meta's answer now: the
  // button must still release the hold as it did before (a wrong click costs
  // nothing, a fresh refusal holds again).
  it("falls back to the customer's word when the answer is an old payment failure", async () => {
    api.checkMetaPayment.mockResolvedValue({ hasPaymentMethod: false, basis: "payment_failure", evidenceAt: "x" })
    api.confirmMetaPayment.mockResolvedValue({ hasPaymentMethod: true, basis: "confirmed", evidenceAt: "y" })
    expect((await checkMetaPaymentNow("acc-1")).basis).toBe("confirmed")
  })
})
