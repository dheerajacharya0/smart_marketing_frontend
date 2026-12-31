"use client"

import { useParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { DetailMissing, DetailSkeleton } from "@/components/detail-pane"
import { useAccountId } from "@/hooks/use-account-id"
import { getErrorStatus } from "@/lib/errors"
import { getSegment } from "@/services/api"
import { SegmentBuilder } from "../../segment-builder"
import { useSegmentSaved } from "../../use-segment-actions"

export default function EditSegmentPage() {
  const { segmentId } = useParams<{ segmentId: string }>()
  const { accountId, resolved, error: accountError, retry: retryAccount } = useAccountId()
  const onSaved = useSegmentSaved(accountId)
  // Read afresh each time: the builder keeps what it starts with, so an older
  // copy would be saved back over someone else's change.
  const { data: segment, isPending, error, refetch } = useQuery({
    queryKey: ["segment-to-edit", accountId, segmentId],
    queryFn: () => getSegment(segmentId, accountId as string),
    enabled: Boolean(accountId),
    gcTime: 0,
    staleTime: Infinity,
  })

  if (!resolved || (accountId && isPending)) return <DetailSkeleton label="Loading segment…" />
  if (!accountId || !segment) {
    const failed = accountError || (error && getErrorStatus(error) !== 404)
    return (
      <DetailMissing
        back="/dashboard/segments"
        backLabel="Back to segments"
        title="Edit segment"
        failed={failed ? "Couldn't load this segment." : null}
        onRetry={() => void (accountId ? refetch() : retryAccount())}
      >
        Segment not found.
      </DetailMissing>
    )
  }
  return <SegmentBuilder key={segment.id} accountId={accountId} segment={segment} onSaved={onSaved} />
}
