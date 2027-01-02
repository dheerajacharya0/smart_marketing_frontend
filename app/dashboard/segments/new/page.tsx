"use client"

import { Suspense } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { DetailMissing, DetailSkeleton } from "@/components/detail-pane"
import { useAccountId } from "@/hooks/use-account-id"
import { getSegmentStarter, readNoReplyStarter } from "@/lib/segment-starters"
import { SegmentBuilder } from "../segment-builder"
import { useSegmentSaved } from "../use-segment-actions"

const LOADING = <DetailSkeleton label="Loading the segment builder…" plain />

function NewSegmentContent() {
  const { accountId, resolved, error, retry } = useAccountId()
  const onSaved = useSegmentSaved(accountId)
  // `?starter=<id>` pre-fills from the starter library. An unknown id resolves
  // to undefined and falls through to a blank builder rather than erroring:
  // a stale bookmark shouldn't be a dead end.
  const params = useSearchParams()
  const campaignId = params.get("readNoReply")
  const starter = campaignId ? readNoReplyStarter(campaignId) : getSegmentStarter(params.get("starter"))

  if (!resolved) return LOADING
  if (!accountId) {
    return (
      <DetailMissing
        back="/dashboard/segments"
        backLabel="Back to segments"
        title="New segment"
        failed={error ? "Couldn't check your linked accounts." : null}
        onRetry={() => void retry()}
      >
        No connected account yet.{" "}
        <Link href="/dashboard/whatsapp/new" className="font-medium text-primary-emphasis underline underline-offset-4">
          Connect one first
        </Link>
        .
      </DetailMissing>
    )
  }
  // Keyed: another starter picked while this one is open begins again.
  return (
    <SegmentBuilder
      key={`${accountId} ${params}`}
      accountId={accountId}
      starter={starter}
      from={starter ? params.toString() : undefined}
      onSaved={onSaved}
    />
  )
}

/** useSearchParams needs a Suspense boundary or the production build fails. */
export default function NewSegmentPage() {
  return (
    <Suspense fallback={LOADING}>
      <NewSegmentContent />
    </Suspense>
  )
}
