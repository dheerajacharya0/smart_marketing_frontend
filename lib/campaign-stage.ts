import type { Campaign } from "@/services/api"

/** The campaign that leads the campaigns page: the one sending now, else the last to finish. */
export function featuredCampaign(campaigns: readonly Campaign[]): Campaign | null {
  const at = (iso: string | null) => (iso ? new Date(iso).getTime() || 0 : 0)
  const withSends = campaigns.filter((c) => c.sentCount > 0)
  const running = withSends
    .filter((c) => c.status === "running")
    .sort((a, b) => at(b.startedAt) - at(a.startedAt))[0]
  if (running) return running
  return (
    withSends.filter((c) => c.status === "completed").sort((a, b) => at(b.completedAt) - at(a.completedAt))[0] ?? null
  )
}

export interface StreamStage {
  label: string
  value: number
  /** Whole percent of messages sent. */
  share: number
}

/** Sent, delivered, read, replied. Replies are left out when the backend didn't send them. */
export function streamStages(
  c: Pick<Campaign, "sentCount" | "deliveredCount" | "readCount" | "repliedCount">,
): StreamStage[] {
  const stage = (label: string, value: number): StreamStage => ({
    label,
    value,
    // Clamped: a late webhook can briefly count more delivered than sent.
    share: c.sentCount > 0 ? Math.min(100, Math.round((value / c.sentCount) * 100)) : 0,
  })
  return [
    stage("Sent", c.sentCount),
    stage("Delivered", c.deliveredCount),
    stage("Read", c.readCount),
    ...(c.repliedCount == null ? [] : [stage("Replied", c.repliedCount)]),
  ]
}

/**
 * The ribbon through those stages, in a box `width` by `height`. Its thickness
 * at each stage is that stage's share, so the picture can't disagree with the
 * numbers under it. A share above zero keeps a hairline, or it would vanish.
 */
export function streamPath(shares: readonly number[], width: number, height: number): string {
  if (shares.length === 0) return ""
  const mid = height / 2
  const half = shares.map((s) => (s > 0 ? Math.max(1, (s / 100) * mid) : 0))
  const col = width / shares.length
  const n = (v: number) => Number(v.toFixed(2))

  // Flat across most of each column, curving over the join to the next.
  const bend = col * 0.3
  let top = `M0,${n(mid - half[0])}`
  let bottom = ""
  for (let i = 1; i < half.length; i++) {
    const x = col * i
    top += ` L${n(x - bend)},${n(mid - half[i - 1])} C${n(x)},${n(mid - half[i - 1])} ${n(x)},${n(mid - half[i])} ${n(x + bend)},${n(mid - half[i])}`
    bottom = ` L${n(x + bend)},${n(mid + half[i])} C${n(x)},${n(mid + half[i])} ${n(x)},${n(mid + half[i - 1])} ${n(x - bend)},${n(mid + half[i - 1])}${bottom}`
  }
  const last = half[half.length - 1]
  return `${top} L${width},${n(mid - last)} L${width},${n(mid + last)}${bottom} L0,${n(mid + half[0])} Z`
}

export interface Thread {
  /** The part everyone in this thread reached. */
  path: string
  /** Where it falls away, and the join it falls in. Absent when it runs to the end. */
  fall?: { path: string; join: number }
}

/**
 * The same shares drawn as `count` threads, each an equal slice of the people
 * sent to. A thread runs level through every step it reached, then falls away
 * before the next. Outer threads fall first, so what is left stays centred.
 * Any share above zero keeps at least one thread.
 */
export function streamThreads(shares: readonly number[], count: number, width: number, height: number): Thread[] {
  if (shares.length === 0) return []
  const n = (v: number) => Number(v.toFixed(1))
  const col = width / shares.length
  const mid = height / 2
  const alive = shares.map((s) => (s > 0 ? Math.max(1, Math.round((s / 100) * count)) : 0))
  // Room above and below for the falling threads.
  const gap = (height * 0.72) / count
  // A slow drift, so level threads still read as moving.
  const drift = (stage: number) => mid + Math.sin(stage * 1.9) * height * 0.06
  const x = (stage: number) => col * (stage + 0.5)

  return Array.from({ length: count }, (_, rank) => {
    const side = rank % 2 === 0 ? -1 : 1
    const offset = side * (Math.floor(rank / 2) + 0.5) * gap
    const y = (stage: number) => drift(stage) + offset
    // Last step this thread reached; counts only ever narrow.
    let last = 0
    while (last + 1 < alive.length && rank < alive[last + 1]) last++

    let path = `M0,${n(y(0))} L${n(x(0))},${n(y(0))}`
    for (let i = 1; i <= last; i++) {
      const cx = n(x(i) - col / 2)
      path += ` C${cx},${n(y(i - 1))} ${cx},${n(y(i))} ${n(x(i))},${n(y(i))}`
    }
    if (last === alive.length - 1) return { path: `${path} L${width},${n(y(last))}` }

    const end = Math.min(height - 1, Math.max(1, y(last) + side * height * 0.22))
    const cx = n(x(last) + col * 0.45)
    return {
      path,
      fall: {
        path: `M${n(x(last))},${n(y(last))} C${cx},${n(y(last))} ${cx},${n(end)} ${n(x(last) + col * 0.9)},${n(end)}`,
        join: last,
      },
    }
  })
}

const people = (n: number) => `${n.toLocaleString()} ${n === 1 ? "person" : "people"}`

/** What happened to a campaign, in one sentence for its row in the list. */
export function campaignSentence(
  c: Pick<Campaign, "status" | "totalRecipients" | "sentCount" | "deliveredCount" | "readCount" | "repliedCount">,
): string {
  const sentOfTotal = `${c.sentCount.toLocaleString()} of ${c.totalRecipients.toLocaleString()}`
  switch (c.status) {
    case "scheduled":
      return c.totalRecipients > 0
        ? `Going to ${people(c.totalRecipients)}.`
        : "Its audience is picked when it sends."
    case "running":
      return `${sentOfTotal} sent so far.`
    case "paused":
      return `Stopped at ${sentOfTotal}.`
    case "cancelled":
      return c.sentCount > 0 ? `Cancelled after ${sentOfTotal}.` : "Cancelled before anything was sent."
    default:
      return c.sentCount === 0
        ? "Nothing was sent."
        : `Reached ${people(c.deliveredCount)}.${c.repliedCount ? ` ${c.repliedCount.toLocaleString()} replied.` : ""}`
  }
}

export type CampaignSort = "newest" | "read" | "sent" | "name"

/** Sorted copy. A campaign with no read rate yet goes last under "read". */
export function sortCampaigns(campaigns: readonly Campaign[], sort: CampaignSort): Campaign[] {
  const when = (c: Campaign) => new Date(c.startedAt || c.scheduledAt || c.createdAt).getTime() || 0
  const rate = (c: Campaign) => (c.sentCount > 0 ? c.readCount / c.sentCount : -1)
  const by: Record<CampaignSort, (a: Campaign, b: Campaign) => number> = {
    newest: (a, b) => when(b) - when(a),
    read: (a, b) => rate(b) - rate(a),
    sent: (a, b) => b.sentCount - a.sentCount,
    name: (a, b) => a.name.localeCompare(b.name),
  }
  return [...campaigns].sort(by[sort])
}

/**
 * How one strand catches the light in a bundle of `count`, lit from the top:
 * bright on top, darker underneath, and never two neighbours quite alike.
 */
export function strand(i: number, count: number): { strokeWidth: number; opacity: number } {
  const depth = count > 1 ? i / (count - 1) : 0
  const grain = ((i * 7) % 5) / 5
  return {
    strokeWidth: Math.round((1.1 + grain * 0.9) * 100) / 100,
    opacity: Math.round((1 - depth * 0.34 - grain * 0.22) * 100) / 100,
  }
}
