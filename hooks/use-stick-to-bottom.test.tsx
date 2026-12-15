// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render } from "@testing-library/react"
import { useStickToBottom } from "./use-stick-to-bottom"

/**
 * jsdom has no layout, so the scroll box's sizes are set by hand and the
 * ResizeObserver is a fake whose callback the test fires.
 */
let resize: () => void = () => {}
class FakeResizeObserver {
  constructor(cb: () => void) {
    resize = cb
  }
  observe() {}
  disconnect() {}
}

function sizes(el: HTMLElement, scrollHeight: number, clientHeight = 300) {
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: scrollHeight })
  Object.defineProperty(el, "clientHeight", { configurable: true, value: clientHeight })
}

let api: ReturnType<typeof useStickToBottom>
function Thread({ id, ready }: { id: string; ready: boolean }) {
  api = useStickToBottom(id, ready)
  if (!ready) return null
  return (
    <div ref={api.scrollRef} data-testid="scroll">
      <div ref={api.contentRef} />
    </div>
  )
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", FakeResizeObserver)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function el() {
  return api.scrollRef.current!
}

describe("useStickToBottom", () => {
  it("opens at the bottom once the thread is ready", () => {
    const { rerender } = render(<Thread id="a" ready={false} />)
    rerender(<Thread id="a" ready />)
    sizes(el(), 1000)
    // The layout effect ran before sizes were known; content settling pins it.
    act(() => resize())
    expect(el().scrollTop).toBe(1000)
  })

  it("stays pinned when content grows (an image loads, the composer grows)", () => {
    render(<Thread id="a" ready />)
    sizes(el(), 1000)
    act(() => resize())
    sizes(el(), 1400)
    act(() => resize())
    expect(el().scrollTop).toBe(1400)
  })

  it("leaves a reader who scrolled up where they are", () => {
    render(<Thread id="a" ready />)
    sizes(el(), 1000)
    act(() => resize())
    el().scrollTop = 100
    el().dispatchEvent(new Event("scroll"))
    sizes(el(), 1400)
    act(() => resize())
    expect(el().scrollTop).toBe(100)
  })

  it("comes back down for the agent's own message", () => {
    render(<Thread id="a" ready />)
    sizes(el(), 1000)
    el().scrollTop = 100
    el().dispatchEvent(new Event("scroll"))
    act(() => api.stick())
    expect(el().scrollTop).toBe(1000)
  })

  it("keeps the reader's place when older messages load above", () => {
    render(<Thread id="a" ready />)
    sizes(el(), 1000)
    el().scrollTop = 0
    el().dispatchEvent(new Event("scroll"))
    act(() => api.keepPlaceOnPrepend()) // 700px from the bottom
    sizes(el(), 1600) // 600px of older rows added above
    act(() => resize())
    expect(el().scrollTop).toBe(600)
  })

  it("does not get stuck when loading older finds nothing", () => {
    render(<Thread id="a" ready />)
    sizes(el(), 1000)
    el().scrollTop = 0
    el().dispatchEvent(new Event("scroll"))
    act(() => api.keepPlaceOnPrepend())
    act(() => api.settle()) // nothing arrived; the page settles after loading
    // Scrolling back to the bottom is noticed again.
    el().scrollTop = 700
    el().dispatchEvent(new Event("scroll"))
    sizes(el(), 1200)
    act(() => resize())
    expect(el().scrollTop).toBe(1200)
  })

  it("restores the place only after the older rows render", () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb))
    render(<Thread id="a" ready />)
    sizes(el(), 1000)
    el().scrollTop = 0
    el().dispatchEvent(new Event("scroll"))
    act(() => api.keepPlaceOnPrepend())
    // The load resolved; React has not committed the rows yet.
    act(() => api.settleAfterRender())
    expect(el().scrollTop).toBe(0)
    // Now they render and the content grows: the resize restores the place.
    sizes(el(), 1600)
    act(() => resize())
    expect(el().scrollTop).toBe(600)
    // The deferred settle that follows changes nothing.
    act(() => {
      while (frames.length) frames.shift()!(0)
    })
    expect(el().scrollTop).toBe(600)
  })
})
