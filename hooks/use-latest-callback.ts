import { useCallback, useLayoutEffect, useRef } from "react"

/**
 * The same function every time, running what was given last. For what is handed
 * to many memoised rows, and only called from their events.
 */
export function useLatestCallback<A extends unknown[], R>(run: (...args: A) => R): (...args: A) => R {
  const latest = useRef(run)
  useLayoutEffect(() => {
    latest.current = run
  })
  return useCallback((...args: A) => latest.current(...args), [])
}
