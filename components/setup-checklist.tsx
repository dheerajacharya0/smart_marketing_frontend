"use client"

import Link from "next/link"
import { Check, ChevronRight, ListChecks } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DetailHeader, DetailPane, DetailSection } from "@/components/detail-pane"
import { ListIcon } from "@/components/list-pane"
import { Progress } from "@/components/ui/progress"
import { ConnectWhatsAppButton } from "@/components/connect-whatsapp-button"
import type { SetupStep, useSetupChecklist } from "@/hooks/use-setup-checklist"
import { cn } from "@/lib/utils"

function StepRow({ step, index }: { step: SetupStep; index: number }) {
  return (
    <li className="flex items-start gap-3 border-b border-border-subtle py-3 last:border-0">
      <span
        className={cn(
          "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums",
          step.done
            ? "border-success/40 bg-success/10 text-success"
            : "border-border text-muted-foreground"
        )}
        aria-hidden="true"
      >
        {step.done ? <Check className="h-3.5 w-3.5" /> : index + 1}
      </span>

      {/* Actions sit under the text on a phone: beside it, two buttons left the
          description a column a word or two wide. */}
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:gap-3">
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "text-sm font-medium",
              step.done && "text-muted-foreground line-through decoration-muted-foreground/40"
            )}
          >
            {step.title}
          </p>
          {!step.done && (
            <p className="mt-0.5 text-xs text-muted-foreground">{step.description}</p>
          )}
        </div>

        {!step.done && (
          <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">
            {step.secondary && !step.blocked ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={step.secondary.onClick}
                disabled={step.secondary.pending}
              >
                {step.secondary.label}
              </Button>
            ) : null}
            {step.id === "connect" ? (
              // Opens Meta's popup from this click — asking "which kind of
              // number?" first cost a fresh account an extra click before
              // anything happened. A number still on WhatsApp is refused by
              // Meta, and that refusal already offers the Business app route;
              // the link is for people who know that up front.
              <div className="flex flex-col items-start gap-1 sm:items-end">
                <ConnectWhatsAppButton label="Connect WhatsApp" size="sm" mode="new" />
                <ConnectWhatsAppButton
                  label="Already on WhatsApp Business app?"
                  size="sm"
                  variant="link"
                  mode="coexistence"
                  className="h-auto px-0 text-xs"
                  // Unconfigured, both fall back to the same link; one is enough.
                  unconfiguredFallback="hide"
                />
              </div>
            ) : step.blocked ? (
              <Button
                size="sm"
                variant="ghost"
                disabled
                title="Finish the steps above first"
                className="text-muted-foreground"
              >
                {step.cta}
              </Button>
            ) : step.external ? (
              // Meta's own settings: a plain anchor in a new tab, so the
              // checklist is still here when they come back.
              <Button asChild size="sm" variant="outline">
                <a href={step.href} target="_blank" rel="noreferrer">
                  {step.cta}
                  <ChevronRight className="ml-1 h-3.5 w-3.5" />
                </a>
              </Button>
            ) : (
              <Button asChild size="sm" variant="outline">
                <Link href={step.href as string}>
                  {step.cta}
                  <ChevronRight className="ml-1 h-3.5 w-3.5" />
                </Link>
              </Button>
            )}
          </div>
        )}
      </div>
    </li>
  )
}

/**
 * First-run guided setup: the path from an empty account to a first sent
 * message, with every step's done-state read from a real backend signal.
 * Home shows its next step above the list; this is all of them.
 */
export function SetupPane({ setup }: { setup: Pick<ReturnType<typeof useSetupChecklist>, "steps" | "completed" | "total" | "dismiss"> }) {
  const { steps, completed, total, dismiss } = setup
  return (
    <DetailPane
      header={
        <DetailHeader
          back="/dashboard"
          backLabel="Back to Home"
          titleBelow
          picture={<ListIcon icon={ListChecks} className="h-10 w-10 bg-primary-soft text-primary-emphasis" />}
          title="Finish setting up"
          line={`${completed} of ${total} done`}
          actions={
            <Button variant="ghost" className="h-11 shrink-0 px-3 sm:h-10" onClick={dismiss}>
              Hide setup
            </Button>
          }
        />
      }
    >
      <DetailSection>
        <Progress
          value={total > 0 ? (completed / total) * 100 : 0}
          aria-label={`Setup progress: ${completed} of ${total} steps complete`}
        />
        <ul className="mt-2">
          {steps.map((step, i) => (
            <StepRow key={step.id} step={step} index={i} />
          ))}
        </ul>
      </DetailSection>
    </DetailPane>
  )
}
