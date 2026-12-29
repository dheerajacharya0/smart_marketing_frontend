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
function Thread({ id, ready, top, onNearTop }: { id: string; ready: boolean; top?: string; onNearTop?: () => Promise<unknown> | null }) {
  api = useStickToBottom(id, ready, top, onNearTop)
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

  it("keeps the reader's place when older messages load above, wherever they scrolled meanwhile", () => {
    const { rerender } = render(<Thread id="a" ready top="m9" />)
    sizes(el(), 1000)
    act(() => resize())
    el().scrollTop = 300
    el().dispatchEvent(new Event("scroll"))
    el().scrollTop = 40 // scrolled on, no event yet
    sizes(el(), 1600) // 600px of older rows added above
    rerender(<Thread id="a" ready top="m1" />)
    expect(el().scrollTop).toBe(640)
  })

  it("moves nothing for another chat, or while at the newest message", () => {
    const { rerender } = render(<Thread id="a" ready top="m9" />)
    sizes(el(), 1000)
    act(() => resize())
    sizes(el(), 1600)
    rerender(<Thread id="a" ready top="m1" />)
    act(() => resize())
    expect(el().scrollTop).toBe(1600)
    sizes(el(), 500)
    rerender(<Thread id="b" ready top="x1" />)
    expect(el().scrollTop).toBe(500)
  })

  it("asks for older messages near the top, and again while a short thread leaves room", () => {
    const more = vi.fn(() => null)
    render(<Thread id="a" ready top="m9" onNearTop={more} />)
    sizes(el(), 9000)
    act(() => resize())
    expect(more).not.toHaveBeenCalled()
    el().scrollTop = 1200
    el().dispatchEvent(new Event("scroll"))
    expect(more).toHaveBeenCalledTimes(1)
    act(() => resize())
    expect(more).toHaveBeenCalledTimes(2)
    // Nothing older: the browser goes on keeping the reader's place itself.
    expect(el().style.overflowAnchor).toBeFalsy()
  })
})
