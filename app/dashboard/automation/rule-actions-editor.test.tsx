// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { AutomationAction, Flow, WhatsappTemplate } from "@/services/api"

/** The text action's "send a template instead" switch for a closed window. */

import { RuleActionsEditor } from "./rule-actions-editor"

const TEMPLATE = {
  name: "payment_thanks",
  language: "en",
  status: "APPROVED",
  category: "UTILITY",
  components: [{ type: "BODY", text: "Thanks for paying {{1}}" }],
} as unknown as WhatsappTemplate

function renderWith(action: AutomationAction, flows: Flow[] = []) {
  const onChange = vi.fn()
  render(
    <RuleActionsEditor
      actions={[action]}
      onChange={onChange}
      issues={[]}
      templates={[TEMPLATE]}
      allTemplates={[TEMPLATE]}
      flows={flows}
      agents={[]}
    />
  )
  return onChange
}

afterEach(cleanup)

describe("send_text closed-window template", () => {
  it("turns on with an empty template to pick", () => {
    const onChange = renderWith({ type: "send_text", text: "Thanks!" })
    fireEvent.click(screen.getByRole("switch"))
    expect(onChange).toHaveBeenCalledWith([
      { type: "send_text", text: "Thanks!", fallbackTemplate: { templateName: "", templateLanguage: "" } },
    ])
  })

  it("turns off by dropping the template, keeping the text", () => {
    const onChange = renderWith({
      type: "send_text",
      text: "Thanks!",
      fallbackTemplate: { templateName: "payment_thanks", templateLanguage: "en" },
    })
    fireEvent.click(screen.getByRole("switch"))
    expect(onChange).toHaveBeenCalledWith([{ type: "send_text", text: "Thanks!" }])
  })

  it("shows the template's value fields once one is picked", () => {
    renderWith({
      type: "send_text",
      text: "Thanks!",
      fallbackTemplate: { templateName: "payment_thanks", templateLanguage: "en" },
    })
    expect(screen.getByText(/Approved templates only/)).toBeTruthy()
    expect(screen.getAllByRole("textbox").length).toBeGreaterThan(1)
  })
})

describe("starting a chatbot", () => {
  const flow = (isActive: boolean) => ({ id: "f1", name: "Sample", isActive }) as Flow
  const start: AutomationAction = { type: "start_flow", flowId: "f1" }

  it("says so when nothing would start", () => {
    renderWith(start, [flow(false)])
    expect(screen.getByText(/This chatbot is off/)).toBeTruthy()
    cleanup()
    renderWith({ ...start, flowId: "gone" }, [flow(true)])
    expect(screen.getByText(/was deleted, or belongs to another number/)).toBeTruthy()
  })

  it("is quiet when it works, or isn't known yet", () => {
    renderWith(start, [flow(true)])
    renderWith(start)
    expect(screen.queryByText(/This chatbot is off|was deleted/)).toBeNull()
  })
})
