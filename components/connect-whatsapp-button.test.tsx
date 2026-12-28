// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { EntitlementUsage } from "@/services/api"

/**
 * Cover for what the button does when Embedded Signup is *not* configured.
 *
 * That state is not hypothetical: production shipped with
 * NEXT_PUBLIC_FACEBOOK_APP_ID and NEXT_PUBLIC_FACEBOOK_ES_CONFIG_ID both empty,
 * so `embeddedSignupReady` was false, and the setup checklist's step 1 — whose
 * only affordance is this button — rendered permanently disabled with nothing
 * to explain it. The behaviour under test is the escape hatch: link to the
 * OAuth path, which needs no frontend Meta credentials.
 *
 * `embeddedSignupReady` is a module-level const computed from build-time env,
 * so it cannot be flipped by setting a variable — the module has to be mocked
 * and re-imported per case.
 */

vi.mock("@/lib/facebook-sdk", () => ({
  embeddedSignupReady: false,
  launchEmbeddedSignup: vi.fn(),
}))

vi.mock("@/services/api", () => ({
  submitEmbeddedSignup: vi.fn(),
  isPlanLimitError: vi.fn(() => false),
}))

vi.mock("@/hooks/use-account-id", () => ({
  useAccountId: () => ({ accountId: "account-1", resolved: true, error: null }),
}))

const entitlementUsage = vi.fn<() => { data: EntitlementUsage | undefined }>(() => ({ data: undefined }))
vi.mock("@/hooks/use-queries", () => ({
  useEntitlementUsage: () => entitlementUsage(),
}))

// Step-by-step setup is behind a flag while Meta reviews it (lib/guided-setup.ts).
// On by default here so the existing cases cover the route itself; the
// "under Meta review" block at the end turns it off.
const guided = vi.hoisted(() => ({ enabled: true }))
vi.mock("@/lib/guided-setup", () => ({
  get GUIDED_SETUP_ENABLED() {
    return guided.enabled
  },
  GUIDED_SETUP_REVIEW_TAG: "Under review by Meta",
  GUIDED_SETUP_REVIEW_MESSAGE: "Meta is reviewing this setup route. It will be available soon.",
}))

afterEach(() => {
  cleanup()
  guided.enabled = true
})

async function renderButton(props: Record<string, unknown> = {}, queryClient?: QueryClient) {
  const { ConnectWhatsAppButton } = await import("./connect-whatsapp-button")
  const client = queryClient ?? new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ConnectWhatsAppButton {...props} />
    </QueryClientProvider>
  )
  return client
}

// Tests here import the component on demand, so the first one also paid its
// cold transform; under a full parallel run that can pass the 5s test
// timeout. Pay it once here, under a hook timeout sized for it.
beforeAll(async () => {
  await import("./connect-whatsapp-button")
}, 30_000)
describe("ConnectWhatsAppButton when Embedded Signup is unconfigured", () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it("links to the OAuth onboarding path instead of disabling itself", async () => {
    await renderButton()

    const link = screen.getByRole("link", { name: /connect whatsapp/i })
    expect(link).toHaveProperty("href", expect.stringContaining("/dashboard/whatsapp/new"))
    // The regression: no dead control anywhere in the output.
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("keeps the caller's label on the fallback", async () => {
    await renderButton({ label: "Connect" })

    expect(screen.getByRole("link", { name: "Connect" })).toBeTruthy()
  })

  it("renders nothing where the caller already offers that route", async () => {
    await renderButton({ unconfiguredFallback: "hide" })

    expect(screen.queryByRole("link")).toBeNull()
    expect(screen.queryByRole("button")).toBeNull()
  })
})

describe("ConnectWhatsAppButton when Embedded Signup is configured", () => {
  const launchEmbeddedSignup = vi.fn()

  class EmbeddedSignupCancelledError extends Error {
    constructor(readonly cancel: unknown) {
      super("cancelled")
    }
  }

  beforeEach(() => {
    vi.resetModules()
    launchEmbeddedSignup.mockReset()
    vi.doMock("@/lib/facebook-sdk", () => ({
      embeddedSignupReady: true,
      launchEmbeddedSignup,
      loadFacebookSdk: vi.fn(() => Promise.resolve({})),
      EmbeddedSignupCancelledError,
    }))
  })

  it("renders the real action, enabled", async () => {
    await renderButton()

    const button = screen.getByRole("button", { name: /connect whatsapp/i })
    expect((button as HTMLButtonElement).disabled).toBe(false)
    expect(screen.queryByRole("link")).toBeNull()
  })

  // The popup can lose window.opener on mobile (WaitingView's STUCK_AFTER_MS
  // fallback exists for exactly this) — pre-select the redirect-based guided
  // setup there instead of the popup choices, since it can't hit that failure.
  it("pre-selects step-by-step setup on a mobile device", async () => {
    const original = navigator.userAgent
    Object.defineProperty(navigator, "userAgent", {
      value:
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
      configurable: true,
    })
    try {
      await renderButton()
      fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))

      expect(
        screen.getByRole("radio", { name: /step-by-step setup/i }).getAttribute("aria-checked")
      ).toBe("true")
      expect(
        screen.getByRole("radio", { name: /a new number/i }).getAttribute("aria-checked")
      ).toBe("false")
    } finally {
      Object.defineProperty(navigator, "userAgent", { value: original, configurable: true })
    }
  })

  it("defaults to the popup on mobile when step-1 already found no business", async () => {
    const original = navigator.userAgent
    Object.defineProperty(navigator, "userAgent", {
      value:
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
      configurable: true,
    })
    try {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      // Same cache entry step-1 (guided setup) writes once it's confirmed
      // Meta has no business for this account — guided would just dead-end
      // there again, so the popup (which can create one inline) should win.
      queryClient.setQueryData(["facebook-business-managers", "account-1"], [])
      await renderButton({}, queryClient)
      fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))

      expect(
        screen.getByRole("radio", { name: /a new number/i }).getAttribute("aria-checked")
      ).toBe("true")
      expect(
        screen.getByRole("radio", { name: /step-by-step setup/i }).getAttribute("aria-checked")
      ).toBe("false")
    } finally {
      Object.defineProperty(navigator, "userAgent", { value: original, configurable: true })
    }
  })

  it("still defaults to the new-number choice on desktop", async () => {
    await renderButton()
    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))

    expect(
      screen.getByRole("radio", { name: /a new number/i }).getAttribute("aria-checked")
    ).toBe("true")
  })

  // The core bug: Meta's v4 Embedded Signup still gates the coexistence
  // branch behind the client-declared featureType (lib/facebook-sdk.ts) — it
  // has to be known before FB.login() fires, so this still has to be asked
  // upfront. Declaring the wrong one makes Meta reject a Business-app number
  // as "already registered" instead of offering coexistence.
  it("asks which kind of number before opening Meta's popup, and sends it", async () => {
    launchEmbeddedSignup.mockReturnValue(new Promise(() => {}))
    await renderButton()

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    expect(launchEmbeddedSignup).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("radio", { name: /my whatsapp business app number/i }))
    fireEvent.click(screen.getByRole("button", { name: /continue with facebook/i }))
    expect(launchEmbeddedSignup).toHaveBeenCalledWith("coexistence")
    // Stays with the user while Meta's window is open.
    expect(await screen.findByText(/finish in the facebook window/i)).toBeTruthy()
  })

  it("offers the step-by-step setup as a third choice", async () => {
    await renderButton()
    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    expect(screen.queryByRole("link", { name: /start guided setup/i })).toBeNull()

    fireEvent.click(screen.getByRole("radio", { name: /step-by-step setup/i }))

    // The main action becomes the wizard, and Meta's popup is not offered.
    expect(screen.getByRole("link", { name: /start guided setup/i })).toHaveProperty(
      "href",
      expect.stringContaining("/dashboard/whatsapp/new")
    )
    expect(screen.queryByRole("button", { name: /continue with facebook/i })).toBeNull()
    expect(launchEmbeddedSignup).not.toHaveBeenCalled()
  })

  it("goes straight to the popup as a new number for a reconnect", async () => {
    launchEmbeddedSignup.mockReturnValue(new Promise(() => {}))
    await renderButton({ askNumberType: false })

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    expect(launchEmbeddedSignup).toHaveBeenCalledWith("new")
  })

  it("opens the popup in the button's own mode without asking first", async () => {
    launchEmbeddedSignup.mockReturnValue(new Promise(() => {}))
    await renderButton({ mode: "coexistence" })

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    expect(launchEmbeddedSignup).toHaveBeenCalledWith("coexistence")
    expect(await screen.findByText(/finish in the facebook window/i)).toBeTruthy()
  })

  it("lands on the choice when a direct popup is closed", async () => {
    launchEmbeddedSignup.mockRejectedValueOnce(new EmbeddedSignupCancelledError(null))
    await renderButton({ mode: "new" })

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))

    expect(await screen.findByText(/closed before setup finished/i)).toBeTruthy()
    expect(screen.getByRole("radio", { name: /step-by-step setup/i })).toBeTruthy()
  })

  // Meta still tells us which one actually happened via the FINISH event
  // name (lib/embedded-signup-session.ts). That's trusted over what was
  // declared upfront when the two disagree — a mismatch is possible, e.g.
  // the number turned out to already be on the app.
  it("uses the mode Meta resolved over what was declared, when they disagree", async () => {
    launchEmbeddedSignup.mockResolvedValueOnce({
      code: "c",
      wabaId: "w",
      phoneNumberId: "p",
      mode: "coexistence",
    })
    const { submitEmbeddedSignup } = await import("@/services/api")
    vi.mocked(submitEmbeddedSignup).mockResolvedValueOnce({
      accountId: "a",
      wabaId: "w",
      phoneNumberId: "p",
      status: "verified",
      registered: true,
    })
    await renderButton()

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    // Default choice is "new" — Meta resolves it as coexistence anyway.
    fireEvent.click(screen.getByRole("button", { name: /continue with facebook/i }))

    expect(await screen.findByText(/now share one number/i)).toBeTruthy()
    expect(submitEmbeddedSignup).toHaveBeenCalledWith(
      "c",
      expect.objectContaining({ mode: "coexistence" })
    )
  })

  // The grace-period timeout in launchEmbeddedSignup (Meta's session message
  // never arrives) resolves with a code but no mode at all — falls back to
  // what was declared upfront rather than leaving it undetermined.
  it("falls back to the declared mode when Meta never says which one it was", async () => {
    launchEmbeddedSignup.mockResolvedValueOnce({ code: "c", wabaId: "w", phoneNumberId: "p" })
    const { submitEmbeddedSignup } = await import("@/services/api")
    vi.mocked(submitEmbeddedSignup).mockResolvedValueOnce({
      accountId: "a",
      wabaId: "w",
      phoneNumberId: "p",
      status: "verified",
      registered: true,
    })
    await renderButton()

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    fireEvent.click(screen.getByRole("button", { name: /continue with facebook/i }))

    expect(await screen.findByText(/whatsapp is connected/i)).toBeTruthy()
    expect(submitEmbeddedSignup).toHaveBeenCalledWith(
      "c",
      expect.objectContaining({ mode: undefined })
    )
  })

  it("shows the result when the connection succeeds", async () => {
    const onSuccess = vi.fn()
    launchEmbeddedSignup.mockResolvedValueOnce({ code: "c" })
    const { submitEmbeddedSignup } = await import("@/services/api")
    vi.mocked(submitEmbeddedSignup).mockResolvedValueOnce({
      accountId: "a",
      wabaId: "w",
      phoneNumberId: "p",
      status: "verified",
      registered: true,
    })
    await renderButton({ onSuccess })

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    fireEvent.click(screen.getByRole("button", { name: /continue with facebook/i }))

    expect(await screen.findByText(/whatsapp is connected/i)).toBeTruthy()
    expect(onSuccess).toHaveBeenCalled()
  })

  // The welcome screen swaps itself for the dashboard on `onDone`; firing it
  // with the result still on screen would unmount the dialog unread.
  it("reports done only once the success screen is closed", async () => {
    const onDone = vi.fn()
    launchEmbeddedSignup.mockResolvedValueOnce({ code: "c" })
    const { submitEmbeddedSignup } = await import("@/services/api")
    const result = { accountId: "a", wabaId: "w", phoneNumberId: "p", status: "verified", registered: true }
    vi.mocked(submitEmbeddedSignup).mockResolvedValueOnce(result)
    await renderButton({ mode: "new", onDone })

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    expect(await screen.findByText(/whatsapp is connected/i)).toBeTruthy()
    expect(onDone).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: /^done$/i }))
    expect(onDone).toHaveBeenCalledWith(result)
  })

  it("does not report done when the dialog is closed without connecting", async () => {
    const onDone = vi.fn()
    launchEmbeddedSignup.mockReturnValue(new Promise(() => {}))
    await renderButton({ mode: "new", onDone })

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    fireEvent.click(await screen.findByRole("button", { name: /^cancel$/i }))
    expect(onDone).not.toHaveBeenCalled()
  })

  it("explains a number still on WhatsApp and offers the Business app route", async () => {
    launchEmbeddedSignup.mockRejectedValueOnce(
      new EmbeddedSignupCancelledError({
        errorMessage: "This phone number is already registered to a WhatsApp account.",
      })
    )
    await renderButton()

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    // Default choice is "new".
    fireEvent.click(screen.getByRole("button", { name: /continue with facebook/i }))

    expect(await screen.findByText(/this number is already on whatsapp/i)).toBeTruthy()

    launchEmbeddedSignup.mockReturnValue(new Promise(() => {}))
    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp business app/i }))
    await waitFor(() => expect(launchEmbeddedSignup).toHaveBeenCalledTimes(2))
    expect(launchEmbeddedSignup).toHaveBeenLastCalledWith("coexistence")
  })

  it("treats Meta's already-registered code like its wording for a new number", async () => {
    launchEmbeddedSignup.mockRejectedValueOnce(new EmbeddedSignupCancelledError({ errorId: "2494064" }))
    await renderButton({ mode: "new" })

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))

    expect(await screen.findByText(/this number is already on whatsapp/i)).toBeTruthy()
  })

  it("turns Meta's error code into steps, with the reference to quote", async () => {
    launchEmbeddedSignup.mockRejectedValueOnce(
      new EmbeddedSignupCancelledError({
        errorId: "2494064",
        errorMessage: "This phone number is already registered to a WhatsApp account.",
        sessionId: "sess-9",
      })
    )
    await renderButton({ mode: "coexistence" })

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))

    expect(await screen.findByText(/still attached somewhere else/i)).toBeTruthy()
    expect(screen.getByText(/business switcher/i)).toBeTruthy()
    expect(screen.getByText(/Error 2494064 · Session sess-9/)).toBeTruthy()
  })

  it("warns before the popup when opened inside an app's built-in browser", async () => {
    const original = navigator.userAgent
    Object.defineProperty(navigator, "userAgent", {
      value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Instagram 350.0",
      configurable: true,
    })
    try {
      await renderButton()
      fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))

      // Mobile pre-selects step-by-step, which signs in with Facebook too.
      expect(screen.getByText(/built-in browser/i)).toBeTruthy()
      fireEvent.click(screen.getByRole("radio", { name: /a new number/i }))
      expect(screen.getByText(/built-in browser/i)).toBeTruthy()
    } finally {
      Object.defineProperty(navigator, "userAgent", { value: original, configurable: true })
    }
  })

  // Closing the dialog doesn't close Meta's window. Someone who finishes
  // there anyway has a WhatsApp account at Meta; dropping the code would leave
  // it connected nowhere.
  it("still connects a signup finished after the dialog was closed", async () => {
    const onSuccess = vi.fn()
    let finishPopup!: (v: { code: string }) => void
    launchEmbeddedSignup.mockReturnValueOnce(new Promise((resolve) => (finishPopup = resolve)))
    const { submitEmbeddedSignup } = await import("@/services/api")
    vi.mocked(submitEmbeddedSignup).mockResolvedValueOnce({
      accountId: "a",
      wabaId: "w",
      phoneNumberId: "p",
      status: "verified",
      registered: true,
    })
    await renderButton({ onSuccess })

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    fireEvent.click(screen.getByRole("button", { name: /continue with facebook/i }))
    fireEvent.click(await screen.findByRole("button", { name: /^cancel$/i }))

    finishPopup({ code: "late" })
    await waitFor(() => expect(submitEmbeddedSignup).toHaveBeenCalledWith("late", expect.anything()))
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
  })

  it("returns to the choice, with a note, when the Facebook window is closed", async () => {
    launchEmbeddedSignup.mockRejectedValueOnce(new EmbeddedSignupCancelledError(null))
    await renderButton()

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    fireEvent.click(screen.getByRole("button", { name: /continue with facebook/i }))

    expect(await screen.findByText(/closed before setup finished/i)).toBeTruthy()
    expect(screen.getByRole("button", { name: /continue with facebook/i })).toBeTruthy()
  })

  it("blocks the popup and offers to upgrade once the plan's number limit is reached", async () => {
    entitlementUsage.mockReturnValueOnce({
      data: {
        plan: "starter",
        trialEndsAt: null,
        limits: { numbers: 1, broadcastsPerMonth: null, activeDrips: null, chatbotJourneys: null, publishedFlows: null, api: false, aiDraftsPerMonth: null, aiCalling: false, support: "self_serve" },
        usage: { numbers: 1, broadcastsThisMonth: 0, activeDrips: 0, chatbotJourneys: 0, publishedFlows: 0, aiDraftsThisMonth: 0 },
      },
    })
    await renderButton()

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))

    expect(await screen.findByText(/reached your plan's number limit/i)).toBeTruthy()
    expect(screen.getByRole("link", { name: /view plans/i })).toHaveProperty(
      "href",
      expect.stringContaining("/dashboard/settings/plan")
    )
    expect(launchEmbeddedSignup).not.toHaveBeenCalled()
  })

  it("offers the guided setup as a fallback once the popup has been waiting a while", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      launchEmbeddedSignup.mockReturnValue(new Promise(() => {}))
      await renderButton()

      fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
      fireEvent.click(screen.getByRole("button", { name: /continue with facebook/i }))
      expect(await screen.findByText(/finish in the facebook window/i)).toBeTruthy()
      expect(screen.queryByRole("link", { name: /try the step-by-step setup/i })).toBeNull()

      await vi.advanceTimersByTimeAsync(45_000)

      const link = await screen.findByRole("link", { name: /try the step-by-step setup/i })
      expect(link).toHaveProperty("href", expect.stringContaining("/dashboard/whatsapp/new"))
    } finally {
      vi.useRealTimers()
    }
  })

  it("offers to check an already-connected number once the popup has been waiting a while, and opens that dialog", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      launchEmbeddedSignup.mockReturnValue(new Promise(() => {}))
      await renderButton()

      fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
      fireEvent.click(screen.getByRole("button", { name: /continue with facebook/i }))
      expect(await screen.findByText(/finish in the facebook window/i)).toBeTruthy()
      expect(screen.queryByRole("button", { name: /check your number/i })).toBeNull()

      await vi.advanceTimersByTimeAsync(45_000)

      fireEvent.click(await screen.findByRole("button", { name: /check your number/i }))

      // The waiting-for-Meta dialog closed and the recovery dialog opened in
      // its place — same escape hatch the other entry points use, reached
      // from the exact moment someone is stuck instead of discovered later.
      expect(screen.queryByText(/finish in the facebook window/i)).toBeNull()
      expect(await screen.findByLabelText(/whatsapp number/i)).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it("lets Pro use the extra numbers it bought", async () => {
    entitlementUsage.mockReturnValue({
      data: {
        plan: "pro",
        trialEndsAt: null,
        // Pro's 5 and 2 extra: the API sends them already added up.
        limits: { numbers: 7, broadcastsPerMonth: null, activeDrips: null, chatbotJourneys: null, publishedFlows: null, api: true, aiDraftsPerMonth: null, aiCalling: true, support: "priority_dedicated" },
        usage: { numbers: 6, broadcastsThisMonth: 0, activeDrips: 0, chatbotJourneys: 0, publishedFlows: 0, aiDraftsThisMonth: 0 },
      },
    })
    launchEmbeddedSignup.mockReturnValue(new Promise(() => {}))
    await renderButton({ askNumberType: false })

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    expect(launchEmbeddedSignup).toHaveBeenCalledWith("new")
    entitlementUsage.mockReturnValue({ data: undefined })
  })

  it("stops at the limit once the extra numbers are used, before Meta's popup", async () => {
    entitlementUsage.mockReturnValue({
      data: {
        plan: "pro",
        trialEndsAt: null,
        // Pro's 5 and 2 extra: the API sends them already added up.
        limits: { numbers: 7, broadcastsPerMonth: null, activeDrips: null, chatbotJourneys: null, publishedFlows: null, api: true, aiDraftsPerMonth: null, aiCalling: true, support: "priority_dedicated" },
        usage: { numbers: 7, broadcastsThisMonth: 0, activeDrips: 0, chatbotJourneys: 0, publishedFlows: 0, aiDraftsThisMonth: 0 },
      },
    })
    launchEmbeddedSignup.mockReturnValue(new Promise(() => {}))
    await renderButton({ askNumberType: false })

    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
    expect(await screen.findByText(/reached your plan's number limit/i)).toBeTruthy()
    expect(launchEmbeddedSignup).not.toHaveBeenCalled()
    entitlementUsage.mockReturnValue({ data: undefined })
  })
})

describe("ConnectWhatsAppButton while step-by-step setup is under Meta review", () => {
  const launchEmbeddedSignup = vi.fn()

  beforeEach(() => {
    vi.resetModules()
    guided.enabled = false
    launchEmbeddedSignup.mockReset()
    vi.doMock("@/lib/facebook-sdk", () => ({
      embeddedSignupReady: true,
      launchEmbeddedSignup,
      loadFacebookSdk: vi.fn(() => Promise.resolve({})),
      EmbeddedSignupCancelledError: class extends Error {},
    }))
  })

  it("shows the choice as under review and doesn't let it be picked", async () => {
    await renderButton()
    fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))

    const card = screen.getByRole("radio", { name: /step-by-step setup/i }) as HTMLButtonElement
    expect(card.disabled).toBe(true)
    expect(screen.getByText("Under review by Meta")).toBeTruthy()

    fireEvent.click(card)
    expect(card.getAttribute("aria-checked")).toBe("false")
    expect(screen.queryByRole("link", { name: /start guided setup/i })).toBeNull()
    expect(screen.getByRole("button", { name: /continue with facebook/i })).toBeTruthy()
  })

  it("keeps the pop-up choice selected on a mobile device", async () => {
    const original = navigator.userAgent
    Object.defineProperty(navigator, "userAgent", {
      value:
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
      configurable: true,
    })
    try {
      await renderButton()
      fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
      expect(screen.getByRole("radio", { name: /a new number/i }).getAttribute("aria-checked")).toBe("true")
    } finally {
      Object.defineProperty(navigator, "userAgent", { value: original, configurable: true })
    }
  })

  it("doesn't point a stuck pop-up at the step-by-step setup", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      launchEmbeddedSignup.mockReturnValue(new Promise(() => {}))
      await renderButton()

      fireEvent.click(screen.getByRole("button", { name: /connect whatsapp/i }))
      fireEvent.click(screen.getByRole("button", { name: /continue with facebook/i }))
      expect(await screen.findByText(/finish in the facebook window/i)).toBeTruthy()

      await vi.advanceTimersByTimeAsync(45_000)

      expect(await screen.findByText(/cancel here and try/i)).toBeTruthy()
      expect(screen.queryByRole("link", { name: /try the step-by-step setup/i })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
