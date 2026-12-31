/** A wheel's line (Firefox reports lines, not pixels). */
const LINE_PX = 32

/**
 * Ref for a row that scrolls sideways: an ordinary mouse wheel moves it, since
 * a wheel only turns up and down. At either end the wheel goes back to the page.
 */
export function wheelSideways(el: HTMLElement | null) {
  if (!el) return
  const onWheel = (e: WheelEvent) => {
    // Zooming, or already sideways (trackpad, shift + wheel): the browser's own job.
    if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
    const by = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY : e.deltaY * LINE_PX
    const before = el.scrollLeft
    el.scrollLeft += by
    if (el.scrollLeft !== before) e.preventDefault()
  }
  el.addEventListener("wheel", onWheel, { passive: false })
  return () => el.removeEventListener("wheel", onWheel)
}
