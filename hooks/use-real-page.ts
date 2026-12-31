import { useEffect } from "react"
import { useQueryClient, type QueryKey } from "@tanstack/react-query"

/**
 * A list can get shorter while someone is on a later page (a retry empties
 * "Failed", people stop matching a segment). Goes back to the last page that
 * still has anyone, and reads it again: the pages seen before were of the
 * longer list. `queryKey` covers every page of the list.
 */
export function useRealPage(
  { offset, setOffset, pageSize, total }: {
    offset: number
    setOffset: (offset: number) => void
    pageSize: number
    /** Undefined until the page is read. */
    total: number | undefined
  },
  queryKey: QueryKey,
) {
  const queryClient = useQueryClient()
  const key = JSON.stringify(queryKey)
  useEffect(() => {
    if (total === undefined || offset === 0 || offset < total) return
    void queryClient.invalidateQueries({ queryKey: JSON.parse(key) as QueryKey })
    setOffset(Math.max(0, Math.ceil(total / pageSize) - 1) * pageSize)
  }, [queryClient, key, total, offset, setOffset, pageSize])
}
