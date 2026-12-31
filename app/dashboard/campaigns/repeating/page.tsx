"use client"

import { Repeat } from "lucide-react"
import { DetailHeader, DetailPane, DetailSection } from "@/components/detail-pane"
import { EmptyState } from "@/components/empty-state"
import { ListIcon, ListSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { useActiveNumber } from "@/hooks/use-active-number"
import { SeriesRow, useRepeatingBroadcasts } from "../repeating-broadcasts"

export default function RepeatingBroadcastsPage() {
  const { active, error, pending, retry } = useActiveNumber()
  const { series, isLoading, isError, refetch } = useRepeatingBroadcasts(active?.accountId, active?.phoneNumberId)

  return (
    <DetailPane
      header={
        <DetailHeader
          back="/dashboard/campaigns"
          backLabel="Back to campaigns"
          picture={<ListIcon icon={Repeat} className="h-10 w-10" />}
          title="Repeating broadcasts"
          line="Each send becomes its own campaign"
        />
      }
    >
      {pending || isLoading ? (
        <DetailSection>
          <ListSkeleton label="Loading repeating broadcasts" />
        </DetailSection>
      ) : isError || (!active && error) ? (
        <DetailSection>
          <LoadFailed
            message="Couldn't load your repeating broadcasts. They still send."
            onRetry={() => void (active ? refetch() : retry())}
          />
        </DetailSection>
      ) : series.length === 0 || !active ? (
        <DetailSection>
          <EmptyState
            plain
            icon={Repeat}
            title="Nothing repeats yet"
            description="Choose Repeat when you create a campaign, and it shows up here."
          />
        </DetailSection>
      ) : (
        series.map((s) => (
          <DetailSection key={s.id}>
            <SeriesRow series={s} accountId={active.accountId} />
          </DetailSection>
        ))
      )}
    </DetailPane>
  )
}
