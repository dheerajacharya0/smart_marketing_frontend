"use client"

import { useState } from "react"
import { Check } from "lucide-react"
import { SignupLink } from "@/components/landing/signup-link"
import { useEarlyInput } from "@/hooks/use-early-input"
import { cn } from "@/lib/utils"
import { TRIAL_DAYS } from "@/lib/landing-faq"
import { chargePerPayment, EXTRA_NUMBER_PER_MONTH, PLAN_PERIODS, PLANS, type PlanPeriod } from "@/lib/plan-prices"
import { formatInr } from "@/lib/savings"

/** The three plans with a billing-period switch. Prices come from lib/plan-prices.ts. */
export function Plans() {
  const [period, setPeriod] = useState<PlanPeriod>("monthly")
  const switchRef = useEarlyInput<HTMLFieldSetElement>((el) => {
    const ticked = el.querySelector<HTMLInputElement>("input:checked")?.value
    const early = PLAN_PERIODS.find((p) => p.key === ticked)
    if (early) setPeriod(early.key)
  })
  const chosen = PLAN_PERIODS.find((p) => p.key === period)!

  return (
    <div>
      <fieldset ref={switchRef} className="mx-auto grid w-full max-w-md grid-cols-3 gap-1 rounded-2xl bg-[var(--calc-seg)] p-1">
        <legend className="sr-only">Billing period</legend>
        {PLAN_PERIODS.map((p) => (
          <label
            key={p.key}
            className={cn(
              "flex min-h-12 cursor-pointer flex-col items-center justify-center rounded-xl px-2 py-1.5 text-sm font-semibold transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-500",
              period === p.key ? "bg-lp-elev text-lp-fg shadow" : "text-lp-muted hover:text-lp-fg",
            )}
          >
            {/* autoComplete off: on Back the browser would re-tick the last choice
                without telling React, leaving old prices and a dead button. */}
            <input
              type="radio"
              autoComplete="off"
              name="plan-period"
              value={p.key}
              checked={period === p.key}
              onChange={() => setPeriod(p.key)}
              className="sr-only"
            />
            {p.label}
            {p.discountPercent > 0 && <span className="text-xs font-semibold text-lp-text">{p.discountPercent}% off</span>}
          </label>
        ))}
      </fieldset>

      <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-3">
        {PLANS.map((plan) => {
          const main = plan.id === "growth"
          return (
            <article
              key={plan.id}
              aria-labelledby={`plan-${plan.id}`}
              className={cn(
                "flex flex-col rounded-3xl border bg-lp-elev p-6 sm:p-7",
                main ? "border-lp-accent shadow-[var(--lp-shadow)]" : "border-lp-line",
              )}
            >
              <h3 id={`plan-${plan.id}`} className="font-landing text-xl font-semibold text-lp-fg">
                {plan.name}
              </h3>
              <p className="mt-1 text-sm text-lp-muted">{plan.blurb}</p>
              <p className="mt-5 flex flex-wrap items-baseline gap-1.5">
                <span className="font-landing text-4xl font-bold tabular-nums tracking-[-0.03em] text-lp-fg">
                  {formatInr(plan.perMonth[period])}
                </span>
                <span className="text-sm text-lp-muted">a month</span>
              </p>
              <p className="mt-1 text-sm text-lp-subtle">
                {chosen.months === 1 ? "Paid monthly" : `${formatInr(chargePerPayment(plan, period))} ${chosen.every}`}, before GST
              </p>
              <ul className="mt-6 flex-1 space-y-2.5">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5 text-[0.95rem] text-lp-text">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-lp-teal" />
                    {f}
                  </li>
                ))}
              </ul>
              {plan.id === "pro" && (
                <p className="mt-4 text-sm text-lp-subtle">Extra numbers: {formatInr(EXTRA_NUMBER_PER_MONTH)} a month each.</p>
              )}
              <SignupLink
                aria-label={`Start free trial, ${plan.name}`}
                className={cn(
                  "mt-7 flex min-h-12 items-center justify-center rounded-full px-5 text-sm font-semibold transition",
                  main
                    ? "bg-lp-btn text-white hover:bg-lp-btn-hover"
                    : "border border-lp-line-strong text-lp-fg hover:border-lp-accent-line hover:bg-lp-accent-soft",
                )}
              >
                Start free trial
              </SignupLink>
            </article>
          )
        })}
      </div>

      <p className="mt-6 text-center text-sm text-lp-muted">
        Every plan has unlimited team seats and 0% markup on Meta&apos;s charges. Your first {TRIAL_DAYS} days include Growth
        features, no card needed.
      </p>
    </div>
  )
}
