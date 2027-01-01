"use client"

import { useMemo, useState } from "react"
import { ExternalLink } from "lucide-react"
import { ListSearch } from "@/components/list-pane"
import { DetailSection } from "@/components/detail-pane"
import { SettingsPage } from "@/components/settings/settings-page"
import { CATEGORY_LABELS, GLOSSARY, type GlossaryEntry } from "@/lib/glossary"

/**
 * Glossary — every Meta/WhatsApp term the app shows, in plain language.
 *
 * The same entries back the inline `<Explain>` tooltips (`lib/glossary.ts`), so
 * a definition can only be written once. Entry ids double as anchor ids, which
 * is what lets anything deep-link to a single term (`/dashboard/glossary#waba`).
 *
 * The search box filters the list on the client and genuinely works — unlike the
 * ornamental "Search documentation" input that was deleted from /dashboard/docs.
 */

const CATEGORY_ORDER = ["setup", "sending", "audience", "billing", "automation"] as const

function matches(entry: GlossaryEntry, query: string): boolean {
  const haystack = [entry.term, entry.short, entry.long ?? "", ...(entry.aliases ?? [])]
    .join(" ")
    .toLowerCase()
  return haystack.includes(query)
}

export default function GlossaryPage() {
  const [query, setQuery] = useState("")

  const grouped = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const entries = needle ? GLOSSARY.filter((entry) => matches(entry, needle)) : GLOSSARY
    return CATEGORY_ORDER.map((category) => ({
      category,
      entries: entries.filter((entry) => entry.category === category),
    })).filter((group) => group.entries.length > 0)
  }, [query])

  const total = grouped.reduce((sum, group) => sum + group.entries.length, 0)

  return (
    <SettingsPage
      title="Glossary"
      intro="What WhatsApp and Meta's terms actually mean, in plain language."
      back={{ href: "/dashboard/docs", label: "Back to help and guides" }}
    >
      <DetailSection>
        <ListSearch label="Search glossary" placeholder="Search terms, try 'limit' or 'template'" value={query} onChange={setQuery} />
      </DetailSection>

      {total === 0 ? (
        <DetailSection>
          <p className="py-6 text-center text-sm text-muted-foreground">
            No term matches &ldquo;{query.trim()}&rdquo;.
          </p>
        </DetailSection>
      ) : (
        grouped.map((group) => (
          <DetailSection
            key={group.category}
            title={CATEGORY_LABELS[group.category]}
            description={`${group.entries.length} term${group.entries.length === 1 ? "" : "s"}`}
          >
            <div className="divide-y divide-border-subtle">
              {group.entries.map((entry) => (
                // id doubles as the deep-link anchor; scroll-mt keeps the
                // heading off the very top edge.
                <div key={entry.id} id={entry.id} className="scroll-mt-4 py-4 first:pt-0 last:pb-0">
                  <h3 className="font-medium">{entry.term}</h3>
                  {entry.aliases && entry.aliases.length > 0 && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Also called: {entry.aliases.join(", ")}
                    </p>
                  )}
                  <p className="mt-2 text-sm">{entry.short}</p>
                  {entry.long && (
                    <p className="mt-2 text-sm text-muted-foreground">{entry.long}</p>
                  )}
                  {entry.learnMore && (
                    // rel="noopener noreferrer" per the Phase S #5 convention.
                    <a
                      href={entry.learnMore}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center text-sm font-medium text-primary underline underline-offset-4"
                    >
                      Meta&apos;s documentation
                      <ExternalLink className="ml-1 h-3 w-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </DetailSection>
        ))
      )}
    </SettingsPage>
  )
}
