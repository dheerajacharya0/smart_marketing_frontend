import { useRef } from "react"
import { MoreVertical } from "lucide-react"

import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

/** What can be done with the open chat, at the end of its header. */
export function ChatMenu({
  blocked,
  onInfo,
  onSearch,
  onShared,
  onBlock,
}: {
  blocked: boolean
  onInfo: () => void
  onSearch: () => void
  onShared: () => void
  onBlock: () => void
}) {
  /** Runs once the menu is gone and no longer holds the focus. */
  const next = useRef<(() => void) | null>(null)
  const items: [string, () => void][] = [
    ["Contact info", onInfo],
    ["Search", onSearch],
    ["Media, links and docs", onShared],
    [blocked ? "Unblock" : "Block", onBlock],
  ]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Chat options">
          <MoreVertical className="h-5 w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-56"
        onCloseAutoFocus={(e) => {
          if (!next.current) return
          e.preventDefault()
          next.current()
          next.current = null
        }}
      >
        {items.map(([label, run]) => (
          <DropdownMenuItem key={label} onSelect={() => (next.current = run)} className="min-h-11">
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
