"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowUp, Sparkles } from "lucide-react"

import { CAMPAIGN_STARTERS } from "@/lib/campaign-starters"
import { leaveAudienceAsk } from "@/lib/audience-ask"

const CAMPAIGN_GOALS = CAMPAIGN_STARTERS.map((goal) => ({
  href: `/dashboard/campaigns?starter=${encodeURIComponent(goal.id)}`,
  label: goal.label,
  blurb: goal.blurb,
}))

/**
 * "Who do you want to reach?": the AI audience builder's front door, with the
 * common goals one tap away. The builder shows the rules and a live count, so
 * nothing is saved or sent from here.
 */
export function AudienceAsk({
  disabledReason,
  starters = CAMPAIGN_GOALS,
}: {
  disabledReason?: string
  /** One-tap ways to begin, under the box. */
  starters?: readonly { href: string; label: string; blurb: string }[]
}) {
  const router = useRouter()
  const [text, setText] = useState("")
  const ready = !disabledReason && text.trim().length >= 3

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!ready) return
    leaveAudienceAsk(text.trim())
    router.push("/dashboard/segments/new")
  }

  return (
    <div>
      <form
        onSubmit={submit}
        className="flex items-center gap-3 rounded-full border border-border bg-card py-1 pl-4 pr-1 transition-colors duration-fast ease-out-soft focus-within:border-primary sm:py-2 sm:pl-5 sm:pr-2"
      >
        <Sparkles aria-hidden className="h-5 w-5 shrink-0" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          disabled={!!disabledReason}
          aria-label="Describe who you want to reach"
          placeholder={disabledReason ?? "People quiet for 3 months"}
          className="h-11 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
        />
        <button
          type="submit"
          disabled={!ready}
          aria-label="Build this audience with AI"
          className="focus-ring flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity duration-fast ease-out-soft disabled:opacity-40"
        >
          <ArrowUp aria-hidden className="h-5 w-5" />
        </button>
      </form>
      {!disabledReason && (
        <ul aria-label="Start with a goal" className="mt-3 flex flex-wrap justify-center gap-2">
          {starters.map((goal) => (
            <li key={goal.href} className="shrink-0">
              <Link
                href={goal.href}
                title={goal.blurb}
                className="focus-ring inline-flex h-11 shrink-0 items-center rounded-full border border-border bg-card px-4 text-sm text-foreground-secondary transition-colors duration-fast ease-out-soft hover:bg-accent sm:h-9"
              >
                {goal.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
