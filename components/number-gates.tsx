import type { ComponentType, ReactNode } from "react"
import Link from "next/link"
import { DetailMissing, DetailSkeleton } from "@/components/detail-pane"
import { EmptyState } from "@/components/empty-state"
import { ListSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { Button } from "@/components/ui/button"
import type { useActiveNumber } from "@/hooks/use-active-number"
import { isGone } from "@/lib/errors"

type ActiveNumber = Pick<ReturnType<typeof useActiveNumber>, "active" | "error" | "hasNoNumber" | "retry">

interface Read {
  data?: unknown
  error: unknown
  /** False once there is an answer, even an empty one. */
  loading?: boolean
  retry: () => unknown
}

/**
 * Lists of what belongs to one WhatsApp number: said in place of the rows until
 * there are some to show. A failed read never looks like "none yet".
 */
export function listGate({
  number,
  read,
  icon,
  things,
  meanwhile,
}: {
  number: ActiveNumber
  read: Read
  icon: ComponentType<{ className?: string }>
  /** "rules" */
  things: string
  /** What goes on working although it can't be shown. */
  meanwhile: string
}): ReactNode | null {
  if (!number.active) {
    if (number.error) {
      return (
        <LoadFailed className="px-4 py-10" message={`Couldn't load your WhatsApp number. ${meanwhile}`} onRetry={() => void number.retry()} />
      )
    }
    if (!number.hasNoNumber) return <ListSkeleton label={`Loading ${things}`} />
    return (
      <EmptyState
        plain
        icon={icon}
        title="No WhatsApp number yet"
        description={`Connect one and your ${things} live here.`}
        className="px-4 py-10"
        action={
          <Button variant="outline" asChild>
            <Link href="/dashboard/whatsapp">Go to WhatsApp setup</Link>
          </Button>
        }
      />
    )
  }
  if (read.data) return null
  if (!read.error) return <ListSkeleton label={`Loading ${things}`} />
  return <LoadFailed className="px-4 py-10" message={`Couldn't load your ${things}. ${meanwhile}`} onRetry={() => void read.retry()} />
}

/** The same for an open item: until it can be shown, and when it isn't there any more. */
export function openGate({
  number,
  read,
  thing,
  meanwhile = "",
  ...header
}: {
  number: ActiveNumber
  /** Left out for something new. */
  read?: Read
  /** "rule" */
  thing: string
  meanwhile?: string
  back: string
  backLabel: string
  title: string
  alone?: boolean
}): ReactNode | null {
  const missing = (children: ReactNode, failed?: { message: string; retry: () => unknown }) => (
    <DetailMissing {...header} failed={failed?.message} onRetry={() => void failed?.retry()}>
      {children}
    </DetailMissing>
  )
  const skeleton = <DetailSkeleton label={`Loading the ${thing}…`} />
  if (!number.active) {
    if (number.error) return missing(null, { message: "Couldn't load your WhatsApp number.", retry: number.retry })
    if (!number.hasNoNumber) return skeleton
    return missing(
      <>
        No WhatsApp number yet.{" "}
        <Link href="/dashboard/whatsapp" className="font-medium text-primary-emphasis underline underline-offset-4">
          Connect one first
        </Link>
        .
      </>,
    )
  }
  if (!read) return null
  // Also when an older copy is still at hand: someone deleted it since.
  if (isGone(read.error)) return missing(`This ${thing} isn't here any more.`)
  if (read.data) return null
  if (!read.error) return read.loading === false ? missing(`This ${thing} isn't here any more.`) : skeleton
  return missing(null, { message: `Couldn't load this ${thing}. ${meanwhile}`.trim(), retry: read.retry })
}
