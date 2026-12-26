// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

/** The "Fix with AI" dialog and the rejected template card, API mocked. */

const api = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message)
    }
  }
  return { ApiError, suggestTemplateFix: vi.fn(), updateWhatsappTemplate: vi.fn() }
})
vi.mock("@/services/api", () => api)
const toastActionError = vi.hoisted(() => vi.fn())
vi.mock("@/lib/plan-limit-toast", () => ({ toastActionError }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock("react-hot-toast", () => ({ toast }))

import { TemplateFixDialog, canSuggestFix } from "./template-fix-dialog"
import { TemplateCard, rejectionReason } from "./template-card"

const template = {
  id: "0b5c8a3e-1f2d-4c6b-9a7e-123456789abc",
  name: "order_update",
  status: "REJECTED",
  category: "UTILITY",
  language: "en_US",
  rejectedReason: "PROMOTIONAL",
  components: [
    { type: "BODY", text: "Hi {{1}}, order shipped. 50% off now!", example: { body_text: [["Asha"]] } },
    { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Thanks" }] },
  ],
}

const fixedComponents = [
  { type: "BODY", text: "Hi {{1}}, your order has shipped today.", example: { body_text: [["Asha"]] } },
  { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Thanks" }] },
]

const fix = (over: Record<string, unknown> = {}) => ({
  id: template.id,
  name: "order_update",
  language: "en_US",
  reason: "PROMOTIONAL",
  reasonText: "The message reads as promotional.",
  fixable: true,
  explanation: "The discount made it read as an ad.",
  changes: ["Removed the discount."],
  changed: true,
  original: { category: "UTILITY", body: "Hi {{1}}, order shipped. 50% off now!", footer: null, examples: ["Asha"] },
  fixed: {
    category: "UTILITY",
    body: "Hi {{1}}, your order has shipped today.",
    footer: null,
    variables: [{ position: 1, name: "customer_name", example: "Asha" }],
  },
  components: fixedComponents,
  compliance: { riskLevel: "low", notes: [] },
  ...over,
})

function renderDialog(props: Partial<Parameters<typeof TemplateFixDialog>[0]> = {}) {
  const handlers = { onClose: vi.fn(), onResubmitted: vi.fn(), onEditFirst: vi.fn() }
  render(<TemplateFixDialog template={template} accountId="acc" {...handlers} {...props} />)
  return handlers
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("TemplateFixDialog", () => {
  it("asks for a fix and shows why, before and after, and what changed", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix())
    renderDialog()
    expect(api.suggestTemplateFix).toHaveBeenCalledWith(template.id, "acc", false)
    await screen.findByText("The discount made it read as an ad.")
    // Examples filled in, as Meta reviews it.
    expect(screen.getByTestId("fixed-body").textContent).toBe("Hi Asha, your order has shipped today.")
    expect(screen.getByText("Hi Asha, order shipped. 50% off now!")).toBeTruthy()
    expect(screen.getByText("Removed the discount.")).toBeTruthy()
    expect(screen.queryByText(/Category:/)).toBeNull()
  })

  it("resubmits the fixed version with its category and components", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix())
    api.updateWhatsappTemplate.mockResolvedValue({})
    const { onResubmitted } = renderDialog()
    fireEvent.click(await screen.findByRole("button", { name: "Resubmit fixed version" }))
    await waitFor(() => expect(onResubmitted).toHaveBeenCalled())
    expect(api.updateWhatsappTemplate).toHaveBeenCalledWith(template.id, {
      accountId: "acc",
      category: "UTILITY",
      components: fixedComponents,
    })
    expect(toast.success).toHaveBeenCalledWith("Fixed template sent to Meta for review")
  })

  it("opens the editor on the fix without submitting", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix({ fixed: { ...fix().fixed, category: "MARKETING" } }))
    const { onEditFirst } = renderDialog()
    fireEvent.click(await screen.findByRole("button", { name: "Edit first" }))
    expect(onEditFirst).toHaveBeenCalledWith(
      expect.objectContaining({ id: template.id, name: "order_update", category: "MARKETING", components: fixedComponents }),
    )
    expect(api.updateWhatsappTemplate).not.toHaveBeenCalled()
  })

  it("names a category change and that marketing costs more", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix({ fixed: { ...fix().fixed, category: "MARKETING" } }))
    renderDialog()
    await screen.findByText(/Category:/)
    expect(screen.getByText("Marketing messages cost more to send.")).toBeTruthy()
  })

  it("offers to keep the category when the fix moves it, and asks again kept", async () => {
    const toMarketing = fix({ fixed: { ...fix().fixed, category: "MARKETING" } })
    const kept = fix({ keepCategory: true, explanation: "Kept as utility." })
    api.suggestTemplateFix.mockImplementation((_id: string, _acc: string, keep: boolean) =>
      Promise.resolve(keep ? kept : toMarketing),
    )
    api.updateWhatsappTemplate.mockResolvedValue({})
    renderDialog()
    fireEvent.click(await screen.findByRole("button", { name: "Keep as Utility" }))
    await screen.findByText("Kept as utility.")
    expect(api.suggestTemplateFix).toHaveBeenLastCalledWith(template.id, "acc", true)
    // Kept: no category change, so no second offer.
    expect(screen.queryByText(/Category:/)).toBeNull()
    expect(screen.queryByRole("button", { name: "Keep as Utility" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Resubmit fixed version" }))
    await waitFor(() => expect(api.updateWhatsappTemplate).toHaveBeenCalled())
    expect(api.updateWhatsappTemplate.mock.calls[0][1].category).toBe("UTILITY")
  })

  it("offers no keep button when the category didn't change", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix())
    renderDialog()
    await screen.findByText("The discount made it read as an ad.")
    expect(screen.queryByRole("button", { name: /Keep as/ })).toBeNull()
  })

  it("says when it can't stay in its category, and goes back to the free fix without a new ask", async () => {
    const toMarketing = fix({ fixed: { ...fix().fixed, category: "MARKETING" }, explanation: "Free fix." })
    const blocked = fix({
      fixable: false,
      changed: false,
      changes: [],
      keepCategory: true,
      categoryBlocked: true,
      neededCategory: "MARKETING",
    })
    api.suggestTemplateFix.mockImplementation((_id: string, _acc: string, keep: boolean) =>
      Promise.resolve(keep ? blocked : toMarketing),
    )
    renderDialog()
    fireEvent.click(await screen.findByRole("button", { name: "Keep as Utility" }))
    await screen.findByText(/can't stay Utility/)
    // Not the prohibited-content message, and nothing to resubmit.
    expect(screen.queryByText(/Rewording can't fix this one/)).toBeNull()
    expect(screen.queryByRole("button", { name: "Resubmit fixed version" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Edit first" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Show the Marketing fix" }))
    await screen.findByText("Free fix.")
    expect(api.suggestTemplateFix).toHaveBeenCalledTimes(2)
  })

  it("goes back to the first fix when the kept ask fails", async () => {
    const toMarketing = fix({ fixed: { ...fix().fixed, category: "MARKETING" }, explanation: "Free fix." })
    const err = new api.ApiError("This month's AI drafts are used", 403)
    api.suggestTemplateFix.mockImplementation((_id: string, _acc: string, keep: boolean) =>
      keep ? Promise.reject(err) : Promise.resolve(toMarketing),
    )
    renderDialog()
    fireEvent.click(await screen.findByRole("button", { name: "Keep as Utility" }))
    fireEvent.click(await screen.findByRole("button", { name: "Back to the first fix" }))
    await screen.findByText("Free fix.")
    expect(api.suggestTemplateFix).toHaveBeenCalledTimes(2)
  })

  it("offers no way back on a failed first ask", async () => {
    api.suggestTemplateFix.mockRejectedValue(new api.ApiError("Busy", 503))
    renderDialog()
    await screen.findByRole("button", { name: "Try again" })
    expect(screen.queryByRole("button", { name: "Back to the first fix" })).toBeNull()
  })

  it("doesn't keep the category for the same template once its text changed", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix({ fixed: { ...fix().fixed, category: "MARKETING" } }))
    const handlers = { onClose: vi.fn(), onResubmitted: vi.fn(), onEditFirst: vi.fn() }
    const { rerender } = render(<TemplateFixDialog template={template} accountId="acc" {...handlers} />)
    fireEvent.click(await screen.findByRole("button", { name: "Keep as Utility" }))
    await waitFor(() => expect(api.suggestTemplateFix).toHaveBeenLastCalledWith(template.id, "acc", true))
    rerender(<TemplateFixDialog template={null} accountId="acc" {...handlers} />)
    const edited = {
      ...template,
      components: [{ type: "BODY", text: "Hi {{1}}, new text. Buy now!", example: { body_text: [["Asha"]] } }],
    }
    rerender(<TemplateFixDialog template={edited} accountId="acc" {...handlers} />)
    await waitFor(() => expect(api.suggestTemplateFix).toHaveBeenLastCalledWith(template.id, "acc", false))
  })

  it("doesn't carry keep-category over to another template", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix({ fixed: { ...fix().fixed, category: "MARKETING" } }))
    const handlers = { onClose: vi.fn(), onResubmitted: vi.fn(), onEditFirst: vi.fn() }
    const { rerender } = render(<TemplateFixDialog template={template} accountId="acc" {...handlers} />)
    fireEvent.click(await screen.findByRole("button", { name: "Keep as Utility" }))
    await waitFor(() => expect(api.suggestTemplateFix).toHaveBeenLastCalledWith(template.id, "acc", true))
    rerender(<TemplateFixDialog template={null} accountId="acc" {...handlers} />)
    const other = { ...template, id: "1b5c8a3e-1f2d-4c6b-9a7e-123456789abc", name: "other" }
    rerender(<TemplateFixDialog template={other} accountId="acc" {...handlers} />)
    await waitFor(() => expect(api.suggestTemplateFix).toHaveBeenLastCalledWith(other.id, "acc", false))
    expect(api.suggestTemplateFix).toHaveBeenCalledTimes(3)
  })

  it("offers no resubmit when rewording can't fix it", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix({ fixable: false, changed: false, changes: [] }))
    renderDialog()
    await screen.findByText(/Rewording can't fix this one/)
    expect(screen.queryByRole("button", { name: "Resubmit fixed version" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Edit first" })).toBeNull()
  })

  it("says so when the AI found nothing to change in the text", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix({ changed: false, changes: [] }))
    renderDialog()
    await screen.findByText(/found nothing to change/)
    expect(screen.queryByRole("button", { name: "Resubmit fixed version" })).toBeNull()
    expect(screen.getByRole("button", { name: "Edit first" })).toBeTruthy()
  })

  it("shows soft warnings and still allows resubmit", async () => {
    api.suggestTemplateFix.mockResolvedValue(
      fix({ compliance: { riskLevel: "medium", notes: ["Too many variables for the length of the message."] } }),
    )
    renderDialog()
    await screen.findByText("Check before resubmitting")
    expect(screen.getByText("Too many variables for the length of the message.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Resubmit fixed version" }).hasAttribute("disabled")).toBe(false)
  })

  it("blocks resubmit when the fix still breaks a hard rule, but allows Edit first", async () => {
    api.suggestTemplateFix.mockResolvedValue(
      fix({ compliance: { riskLevel: "high", notes: ["Meta rejects a body that starts or ends with a variable."] } }),
    )
    renderDialog()
    await screen.findByText("Fix these in the editor before resubmitting")
    expect(screen.getByText("Meta rejects a body that starts or ends with a variable.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Resubmit fixed version" }).hasAttribute("disabled")).toBe(true)
    expect(screen.getByRole("button", { name: "Edit first" }).hasAttribute("disabled")).toBe(false)
  })

  it("shows the fix again on reopen without asking the AI again", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix())
    const handlers = { onClose: vi.fn(), onResubmitted: vi.fn(), onEditFirst: vi.fn() }
    const { rerender } = render(<TemplateFixDialog template={template} accountId="acc" {...handlers} />)
    await screen.findByText("The discount made it read as an ad.")
    rerender(<TemplateFixDialog template={null} accountId="acc" {...handlers} />)
    rerender(<TemplateFixDialog template={template} accountId="acc" {...handlers} />)
    await screen.findByText("The discount made it read as an ad.")
    expect(api.suggestTemplateFix).toHaveBeenCalledTimes(1)
  })

  it("waits for the same ask when closed and reopened while it is running", async () => {
    let finish: (value: unknown) => void = () => {}
    api.suggestTemplateFix.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const handlers = { onClose: vi.fn(), onResubmitted: vi.fn(), onEditFirst: vi.fn() }
    const { rerender } = render(<TemplateFixDialog template={template} accountId="acc" {...handlers} />)
    rerender(<TemplateFixDialog template={null} accountId="acc" {...handlers} />)
    rerender(<TemplateFixDialog template={template} accountId="acc" {...handlers} />)
    finish(fix())
    await screen.findByText("The discount made it read as an ad.")
    expect(api.suggestTemplateFix).toHaveBeenCalledTimes(1)
  })

  it("asks again when the template's text changed since the last fix", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix())
    const handlers = { onClose: vi.fn(), onResubmitted: vi.fn(), onEditFirst: vi.fn() }
    const { rerender } = render(<TemplateFixDialog template={template} accountId="acc" {...handlers} />)
    await screen.findByText("The discount made it read as an ad.")
    rerender(<TemplateFixDialog template={null} accountId="acc" {...handlers} />)
    const edited = { ...template, components: [{ type: "BODY", text: "Hi {{1}}, new text. Buy now!", example: { body_text: [["Asha"]] } }] }
    rerender(<TemplateFixDialog template={edited} accountId="acc" {...handlers} />)
    await waitFor(() => expect(api.suggestTemplateFix).toHaveBeenCalledTimes(2))
  })

  it("shows the original footer next to the rejected text", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix({ original: { ...fix().original, footer: "Team Asha Stores" } }))
    renderDialog()
    await screen.findByText("Team Asha Stores")
  })

  it("shows the error with a retry, and asks again on Try again", async () => {
    const err = new api.ApiError("This month's AI drafts are used", 403)
    api.suggestTemplateFix.mockRejectedValueOnce(err).mockResolvedValueOnce(fix())
    renderDialog()
    await screen.findByText("This month's AI drafts are used")
    expect(toastActionError).toHaveBeenCalledWith(err, "Couldn't get a fix for this template")
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    await screen.findByText("The discount made it read as an ad.")
    expect(api.suggestTemplateFix).toHaveBeenCalledTimes(2)
  })

  it("reports a failed resubmit and stays open", async () => {
    api.suggestTemplateFix.mockResolvedValue(fix())
    const err = new api.ApiError("Meta said no", 400)
    api.updateWhatsappTemplate.mockRejectedValue(err)
    const { onResubmitted } = renderDialog()
    fireEvent.click(await screen.findByRole("button", { name: "Resubmit fixed version" }))
    await waitFor(() => expect(toastActionError).toHaveBeenCalledWith(err, "Couldn't resubmit the template"))
    expect(onResubmitted).not.toHaveBeenCalled()
  })

  it("asks nothing while closed", () => {
    renderDialog({ template: null })
    expect(api.suggestTemplateFix).not.toHaveBeenCalled()
  })
})

describe("TemplateCard on a rejected template", () => {
  const card = (t: Record<string, unknown>, onFix?: () => void) =>
    render(
      <TemplateCard
        template={t as never}
        editable
        deleting={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onFix={onFix}
      />,
    )

  it("shows the stored reason and offers the fix", () => {
    const onFix = vi.fn()
    card(template, onFix)
    expect(screen.getByText("Rejected: promotional")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Fix with AI" }))
    expect(onFix).toHaveBeenCalled()
  })

  it("offers no fix on an approved template", () => {
    card({ ...template, status: "APPROVED", rejectedReason: null }, vi.fn())
    expect(screen.queryByRole("button", { name: "Fix with AI" })).toBeNull()
    expect(screen.queryByText(/Rejected:/)).toBeNull()
  })

  it("hides an old reason on a template that isn't rejected now", () => {
    card({ ...template, status: "PAUSED" }, vi.fn())
    expect(screen.queryByText(/Rejected:/)).toBeNull()
    expect(screen.queryByRole("button", { name: "Fix with AI" })).toBeNull()
  })

  it("offers the fix only where the backend can make one", () => {
    expect(canSuggestFix(template as never)).toBe(true)
    expect(canSuggestFix({ ...template, status: "APPROVED" } as never)).toBe(false)
    expect(canSuggestFix({ ...template, id: undefined } as never)).toBe(false)
    expect(canSuggestFix({ ...template, category: "AUTHENTICATION" } as never)).toBe(false)
    expect(
      canSuggestFix({
        ...template,
        components: [
          {
            type: "BODY",
            text: "Hi {{customer_name}}",
            example: { body_text_named_params: [{ param_name: "customer_name", example: "Asha" }] },
          },
        ],
      } as never),
    ).toBe(false)
  })

  it("reads either reason field and ignores NONE", () => {
    expect(rejectionReason({ name: "a", rejectedReason: "SCAM" })).toBe("SCAM")
    expect(rejectionReason({ name: "a", rejected_reason: "INVALID_FORMAT" })).toBe("INVALID_FORMAT")
    expect(rejectionReason({ name: "a", rejectedReason: "NONE" })).toBeNull()
    expect(rejectionReason({ name: "a", rejectedReason: null, rejected_reason: " " })).toBeNull()
  })
})
