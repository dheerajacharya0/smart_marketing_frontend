"use client"

import type { ReactNode } from "react"
import { Loader2, MoreHorizontal } from "lucide-react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/** Rows split by hairlines, straight on the page: no box, no column headings. */
export function OpenList({ className, children, label }: { className?: string; children: ReactNode; label?: string }) {
  return (
    <ul aria-label={label} className={cn("divide-y divide-border-subtle border-b border-border-subtle", className)}>
      {children}
    </ul>
  )
}

/** Put on a row's title link or button so the whole `relative` row opens it. Controls in the row need `relative z-10`. */
export const COVERS_ROW =
  "text-left after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"

export function OpenListSkeleton({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div aria-busy aria-label="Loading" className="divide-y divide-border-subtle border-b border-border-subtle">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="space-y-4 py-7">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className={cn("h-16 w-full", className)} />
        </div>
      ))}
    </div>
  )
}

/** Everything else a row can do, behind one button. */
export function RowMenu({ label, busy, children }: { label: string; busy?: boolean; children: ReactNode }) {
  return (
    // Non-modal: a modal menu that opens a dialog leaves the page ignoring the
    // next click once that dialog closes (Radix).
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative z-10 h-11 w-11 shrink-0 rounded-full" aria-label={label} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** One question, asked at page level, because a menu closes before a dialog could open inside it. */
export function ConfirmDelete({
  title,
  description,
  onConfirm,
  onClose,
}: {
  /** Null keeps it closed. */
  title: string | null
  description: ReactNode
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <AlertDialog open={title !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** The numbers that belong to a page's title, on its deep surface. */
export function BandFigures({ figures, className }: { figures: { value: ReactNode; label: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn("mt-5 flex flex-wrap gap-x-7 gap-y-3 sm:mt-6 sm:gap-x-12", className)}>
      {figures.map((f, i) => (
        <div key={i} className="flex flex-col">
          <dt className="stage-muted text-xs sm:text-sm">{f.label}</dt>
          <dd className="order-first font-display text-2xl font-semibold sm:text-4xl">{f.value}</dd>
        </div>
      ))}
    </dl>
  )
}
