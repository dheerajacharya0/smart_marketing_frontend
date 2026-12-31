import { useCallback, useEffect, useRef } from "react"

/** Whether this screen is still open, for work that ends after the person may have left it. */
export function useStillHere() {
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  return useCallback(() => here.current, [])
}
