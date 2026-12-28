"use client"

import { useState } from "react"
import { getErrorMessage } from "@/lib/errors"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useCampaigns, useSegments, queryKeys } from "@/hooks/use-queries"
import { Megaphone, Filter, Pencil, Plus, Trash2, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { Explain } from "@/components/explain"
import { SEGMENT_STARTERS } from "@/lib/segment-starters"
import { EmptyState } from "@/components/empty-state"
import { Bundle } from "@/components/bundle"
import { LoadFailed } from "@/components/load-failed"
import { ConfirmDelete, COVERS_ROW, OpenList, OpenListSkeleton, RowMenu } from "@/components/open-list"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { describeGroup } from "@/lib/segment-rules"
import { AudienceAsk } from "../campaigns/audience-ask"
import { toast } from "react-hot-toast"
import { deleteSegment, type Segment } from "@/services/api"
import { useAccountId } from "@/hooks/use-account-id"

const STARTERS = SEGMENT_STARTERS.map((s) => ({
  href: `/dashboard/segments/new?starter=${encodeURIComponent(s.id)}`,
  label: s.label,
  blurb: s.blurb,
}))

export default function SegmentsPage() {
  const router = useRouter()
  const { accountId, resolved: accountResolved, error: accountError } = useAccountId()
  const queryClient = useQueryClient()

  // Migrated to TanStack Query (Phase A.1): caching + dedup + auto-refetch.
  const [deleting, setDeleting] = useState<Segment | null>(null)
  const { data: segments = [], isLoading, error, refetch } = useSegments(accountId)

  const deleteMutation = useMutation({
    mutationFn: (segment: Segment) => deleteSegment(segment.id, accountId as string),
    onSuccess: () => {
      toast.success("Segment deleted")
      queryClient.invalidateQueries({ queryKey: queryKeys.segments(accountId ?? "") })
    },
    onError: (err) => toast.error(getErrorMessage(err) || "Failed to delete segment"),
  })
  const deletingId = deleteMutation.isPending ? deleteMutation.variables?.id : null

  const handleDelete = (segment: Segment) => {
    if (!accountId) return
    deleteMutation.mutate(segment)
  }

  const { data: campaigns } = useCampaigns(accountId)
  const campaignName = (id: string) => campaigns?.find((c) => c.id === id)?.name
  const biggest = Math.max(0, ...segments.map((s) => s.memberCount ?? 0))

  // Without an account there is nothing to create a segment against, so the
  // button and the starter cards go inert. Say which flavour of inert: a
  // failed lookup looks exactly like having no account, and reads as a bug.
  const blockedReason = accountId
    ? undefined
    : !accountResolved
      ? "Checking your linked accounts…"
      : accountError
        ? "Couldn't check your linked accounts. Reload the page."
        : "Link a WhatsApp Business or Facebook account first."

  return (
    <div className="space-y-8">
      <PageHeader
        title="Segments"
        description={
          <>
            <Explain term="segment">Groups of customers</Explain> that keep themselves up to date. Describe who you want,
            or start from a common one.
          </>
        }
        actions={
          <Button
            variant="outline"
            className="h-11"
            onClick={() => router.push("/dashboard/segments/new")}
            disabled={!accountId}
            title={blockedReason}
          >
            <Plus /> New segment
          </Button>
        }
      >
        <div className="mt-5 sm:mt-7">
          <AudienceAsk disabledReason={blockedReason} starters={STARTERS} />
        </div>
      </PageHeader>

      {accountResolved && !accountId ? (
        <EmptyState
          icon={Filter}
          title={accountError ? "Couldn't check your linked accounts" : "No connected account yet"}
          description={
            accountError
              ? "A segment belongs to an account, and that lookup failed, so creating one is switched off. This is a connection problem, not a missing account."
              : "A segment filters the customers of a connected account. Link one and your segments live here."
          }
          action={
            accountError ? (
              <Button variant="outline" onClick={() => window.location.reload()}>
                Reload
              </Button>
            ) : (
              <Button asChild>
                <Link href="/dashboard/whatsapp/new">Connect an account</Link>
              </Button>
            )
          }
        />
      ) : isLoading || !accountResolved ? (
        <OpenListSkeleton className="h-10" />
      ) : error ? (
        <LoadFailed message={getErrorMessage(error, "Couldn't load your segments.")} onRetry={() => void refetch()} />
      ) : segments.length === 0 ? (
        <EmptyState
          icon={Filter}
          title="No segments yet"
          description={
            <>
              A segment is a saved group: by labels, <Explain term="attribute">attributes</Explain>, how lately they wrote,
              or what they did with a campaign.
            </>
          }
          action={
            <Button onClick={() => router.push("/dashboard/segments/new")}>
              <Plus /> New segment
            </Button>
          }
        />
      ) : (
        <OpenList label="Your segments">
          {segments.map((segment) => {
            const size = segment.memberCount ?? null
            return (
              <li
                key={segment.id}
                className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 py-6 transition-colors duration-fast ease-out-soft hover:bg-surface-2 md:grid-cols-[7rem_10rem_minmax(0,1fr)_auto] md:gap-x-6 md:px-2"
              >
                <p className="order-2 col-span-2 flex items-baseline gap-2 md:order-none md:col-span-1 md:block md:text-right">
                  <span className="font-display text-3xl font-semibold leading-none">{size === null ? "-" : size.toLocaleString()}</span>
                  <span className="text-sm text-foreground-secondary md:mt-1 md:block">{size === 1 ? "person" : "people"}</span>
                </p>
                <Bundle value={size ?? 0} max={biggest} className="hidden md:block" />
                <div className="min-w-0 md:col-start-3">
                  <h2 className="break-words text-lg leading-snug">
                    <Link href={`/dashboard/segments/${segment.id}`} className={COVERS_ROW}>
                      {segment.name}
                    </Link>
                  </h2>
                  <p className="mt-0.5 line-clamp-2 text-sm text-foreground-secondary">
                    {segment.description ||
                      (segment.type === "static" || !segment.rules
                        ? "A fixed list. It changes only when you add or remove someone."
                        : `Everyone who: ${describeGroup(segment.rules, campaignName)}`)}
                  </p>
                </div>
                <div className="relative z-10 flex items-center gap-1 self-start md:self-center">
                  <Button asChild variant="soft" className="hidden h-11 lg:inline-flex">
                    <Link href={`/dashboard/campaigns?segment=${segment.id}`}>
                      <Megaphone /> Message them
                    </Link>
                  </Button>
                  <RowMenu label={`Actions for ${segment.name}`} busy={deletingId === segment.id}>
                    <DropdownMenuItem asChild>
                      <Link href={`/dashboard/campaigns?segment=${segment.id}`}>
                        <Megaphone /> Message them
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href={`/dashboard/segments/${segment.id}`}>
                        <Users /> See who is in it
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href={`/dashboard/segments/${segment.id}/edit`}>
                        <Pencil /> Edit
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(segment)}>
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </RowMenu>
                </div>
              </li>
            )
          })}
        </OpenList>
      )}

      <ConfirmDelete
        title={deleting && `Delete "${deleting.name}"?`}
        description="Your customers are not affected. Only the saved group goes. This can't be undone."
        onConfirm={() => deleting && handleDelete(deleting)}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}
