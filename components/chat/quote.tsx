import { cn } from "@/lib/utils"

/** A message being answered: who wrote it and its first lines, as in WhatsApp. */
export function Quote({ name, text, className, lines = 3 }: { name: string; text: string; className?: string; lines?: 1 | 3 }) {
  return (
    <span className={cn("block min-w-0 overflow-hidden rounded-md border-l-4 border-primary bg-foreground/5 px-2 py-1 text-left", className)}>
      <span className="block truncate text-[13px] font-medium leading-5 text-primary-emphasis">{name}</span>
      <span
        className={cn(
          "text-[13px] leading-[1.125rem] text-foreground-secondary [overflow-wrap:anywhere]",
          lines === 1 ? "line-clamp-1" : "line-clamp-3",
        )}
      >
        {text}
      </span>
    </span>
  )
}
