import { describe, expect, it } from "vitest"
import { adminMessage, whatsappShareUrl } from "@/lib/meta-admin-message"

const billing =
  "https://business.facebook.com/billing_hub/payment_settings/?asset_id=4518286741721149&business_id=375823601592104&placement=standalone"
const security = "https://business.facebook.com/latest/settings/security_center/?business_id=375823601592104"

describe("adminMessage", () => {
  it("names the account and lists each fix with its link", () => {
    const text = adminMessage({
      number: "+91 63512 71292",
      wabaId: "4518286741721149",
      wabaName: "DieVision - The Dievision Infotech",
      businessName: "DieVision",
      fixes: [
        { label: "No working payment method", url: billing },
        { label: "Business not verified", url: security },
      ],
    })
    expect(text).toContain("+91 63512 71292")
    expect(text).toContain("full admin of our Meta business (DieVision)")
    expect(text).toContain("WhatsApp Business account: DieVision - The Dievision Infotech (ID 4518286741721149)")
    expect(text).toContain(`1. No working payment method: ${billing}`)
    expect(text).toContain(`2. Business not verified: ${security}`)
  })

  it("says limiting, not blocking, for a number Meta only limits", () => {
    const text = adminMessage({ number: "+1 555", fixes: [], blocked: false })
    expect(text).toContain("Meta is limiting WhatsApp messages")
    expect(adminMessage({ number: "+1 555", fixes: [] })).toContain("Meta is blocking WhatsApp messages")
  })

  it("lists one step per link", () => {
    const text = adminMessage({
      number: "+1 555",
      fixes: [
        { label: "No working payment method", url: billing },
        { label: "Meta billing problem", url: billing },
        { label: "Business not verified", url: security },
      ],
    })
    expect(text).toContain(`1. No working payment method: ${billing}`)
    expect(text).toContain(`2. Business not verified: ${security}`)
    expect(text).not.toContain("Meta billing problem")
  })

  it("works with only an id, or no account at all", () => {
    expect(
      adminMessage({ number: "+1 555", wabaId: "123", fixes: [{ label: "x", url: "https://business.facebook.com/" }] })
    ).toContain("WhatsApp Business account: ID 123")
    const bare = adminMessage({ number: "+1 555", fixes: [] })
    expect(bare).not.toContain("WhatsApp Business account")
    expect(bare).toContain("full admin of our Meta business can fix it")
  })
})

describe("whatsappShareUrl", () => {
  it("encodes the whole message, links and line breaks included", () => {
    const url = whatsappShareUrl(`a & b\n1. x: ${billing}`)
    expect(url.startsWith("https://wa.me/?text=")).toBe(true)
    expect(decodeURIComponent(url.slice("https://wa.me/?text=".length))).toBe(`a & b\n1. x: ${billing}`)
  })
})
