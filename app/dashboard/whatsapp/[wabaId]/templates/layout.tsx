"use client"

import type React from "react"
import { BackButton } from "@/components/back-button"
import { TemplatesBackProvider, useTemplatesBackOverride } from "./back-context"

function TemplatesBackButton() {
  const ctx = useTemplatesBackOverride()
  return <BackButton onClick={ctx?.override ?? undefined} />
}

export default function TemplatesLayout({ children }: { children: React.ReactNode }) {
  return (
    <TemplatesBackProvider>
      <div className="space-y-6">
        <div>
          <TemplatesBackButton />
        </div>
        {children}
      </div>
    </TemplatesBackProvider>
  )
}
