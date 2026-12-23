"use client"

import { Suspense, useEffect, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Loader2 } from "lucide-react"
import { completeGoogleSheetsConnect } from "@/services/api"

/** Codes already sent: a code works once, and React may run the effect twice. */
const sent = new Set<string>()

/**
 * Where Google sends the owner back after the consent screen. Posts what
 * Google put on the URL to the API with the owner's own login (the API checks
 * it's the person who started), then returns to Integrations, which says how
 * it went. `useSearchParams()` needs the Suspense boundary below or the
 * production build fails.
 */
function Finish() {
  const params = useSearchParams()
  const router = useRouter()
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    const code = params.get("code") ?? undefined
    const state = params.get("state") ?? undefined
    const error = params.get("error") ?? undefined
    const back = (query: Record<string, string>) =>
      router.replace(`/dashboard/integrations?${new URLSearchParams(query)}`)

    if (code && sent.has(code)) return
    if (code) sent.add(code)
    completeGoogleSheetsConnect({ code, state, error })
      .then((res) =>
        back(res.result === "connected" ? { sheets: "connected" } : { sheets: "error", error: res.error })
      )
      .catch(() => back({ sheets: "error", error: "failed" }))
  }, [params, router])

  return (
    <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> Connecting Google Sheets…
    </div>
  )
}

export default function GoogleSheetsReturnPage() {
  return (
    <Suspense fallback={null}>
      <Finish />
    </Suspense>
  )
}
