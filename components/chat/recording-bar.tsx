import { ChevronLeft, Mic, Pause, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { useVoiceRecorder } from "@/hooks/use-voice-recorder"
import { clock } from "@/lib/clock"
import { cn } from "@/lib/utils"

/** In place of the text box while a voice message is recorded. */
export function RecordingBar({ recorder, held }: { recorder: ReturnType<typeof useVoiceRecorder>; held: boolean }) {
  const { state, seconds, levels } = recorder
  return (
    <div
      role="group"
      aria-label="Recording a voice message"
      className="flex min-h-11 min-w-0 flex-1 select-none items-center gap-2 rounded-3xl bg-card px-1 shadow-xs"
    >
      {held ? (
        <span className="w-2" />
      ) : (
        <Button type="button" variant="ghost" size="icon" aria-label="Discard recording" onClick={recorder.cancel} className="h-11 w-11 shrink-0 rounded-full">
          <Trash2 className="h-5 w-5" />
        </Button>
      )}
      <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full bg-destructive", state === "recording" && "motion-safe:animate-pulse")} />
      <span role="timer" className="shrink-0 text-base tabular-nums">
        {clock(seconds)}
      </span>
      {held ? (
        <span className="flex flex-1 items-center justify-center gap-1 truncate text-sm text-foreground-secondary">
          <ChevronLeft className="h-4 w-4" aria-hidden /> Slide to cancel
        </span>
      ) : (
        <>
          {state === "lost" && (
            <span role="alert" className="min-w-0 flex-1 truncate text-sm text-destructive">
              Microphone lost
            </span>
          )}
          <span aria-hidden className={cn("flex h-6 min-w-0 flex-1 items-center justify-end gap-0.5 overflow-hidden", state === "lost" && "hidden")}>
            {levels.map((level, i) => (
              <span key={i} className="w-0.5 shrink-0 rounded-full bg-foreground-secondary" style={{ height: `${Math.max(12, Math.min(100, level * 160))}%` }} />
            ))}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={state === "starting" || state === "lost"}
            aria-label={state === "paused" ? "Go on recording" : "Pause recording"}
            onClick={state === "paused" ? recorder.resume : recorder.pause}
            className="h-11 w-11 shrink-0 rounded-full text-destructive hover:text-destructive"
          >
            {state === "paused" ? <Mic className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
          </Button>
        </>
      )}
    </div>
  )
}
