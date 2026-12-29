"use client"

import { useEffect, useRef, useState } from "react"
import { Download, Loader2, Mic, Music, Pause, Play } from "lucide-react"

import { clock } from "@/lib/clock"
import { cn } from "@/lib/utils"

const SPEEDS = [1, 1.5, 2]

/** One at a time: starting a second pauses the first. */
let playing: HTMLAudioElement | null = null

/** A voice message or sound file: play, move along it, and go faster. */
export function AudioPlayer({
  src,
  voice,
  loading,
  onLoad,
}: {
  /** Null until it has been fetched. */
  src: string | null
  voice?: boolean
  loading: boolean
  onLoad: () => void
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const [running, setRunning] = useState(false)
  const [at, setAt] = useState(0)
  const [length, setLength] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [unplayable, setUnplayable] = useState(false)
  const wanted = useRef(false)

  const play = () => {
    const el = audio.current
    if (!el) return
    if (playing !== el) playing?.pause()
    playing = el
    // A phone may refuse when the file took long to arrive: the next tap plays it.
    el.play().catch(() => setRunning(false))
  }
  useEffect(() => {
    if (!src || !wanted.current) return
    wanted.current = false
    play()
  }, [src])
  useEffect(() => {
    const el = audio.current
    return () => {
      if (playing === el) playing = null
    }
  }, [])

  const Kind = voice ? Mic : Music
  if (unplayable && src) {
    return (
      <a href={src} download={voice ? "voice-message" : "audio"} className="focus-ring flex min-h-11 w-64 max-w-full items-center gap-2 rounded-md px-1 text-sm">
        <Download className="h-5 w-5 shrink-0" aria-hidden /> This browser can&apos;t play it. Download
      </a>
    )
  }
  return (
    <div className="flex w-64 max-w-full items-center gap-1" role="group" aria-label={voice ? "Voice message" : "Audio"}>
      <button
        type="button"
        aria-label={running ? "Pause" : "Play"}
        onClick={() => {
          if (running) return audio.current?.pause()
          if (src) return play()
          wanted.current = true
          if (!loading) onLoad()
        }}
        className="focus-ring flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground-secondary"
      >
        {loading ? <Loader2 className="h-6 w-6 animate-spin" /> : running ? <Pause className="h-7 w-7 fill-current" /> : <Play className="h-7 w-7 fill-current" />}
      </button>
      <span className="min-w-0 flex-1">
        <input
          type="range"
          aria-label="Position"
          aria-valuetext={`${clock(at)} of ${clock(length)}`}
          min={0}
          max={length || 1}
          step={0.1}
          value={at}
          disabled={!length}
          onChange={(e) => {
            const to = Number(e.target.value)
            setAt(to)
            if (audio.current) audio.current.currentTime = to
          }}
          className="block h-5 w-full cursor-pointer accent-primary"
        />
        <span className="block text-[11px] leading-4 tabular-nums text-foreground-secondary">{length || at ? clock(at || length) : voice ? "Voice message" : "Audio"}</span>
      </span>
      {running || at > 0 ? (
        <button
          type="button"
          aria-label={`Speed ${speed}×`}
          onClick={() => {
            const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
            setSpeed(next)
            if (audio.current) audio.current.playbackRate = next
          }}
          className="focus-ring flex h-11 w-11 shrink-0 items-center justify-center"
        >
          <span className="rounded-full bg-foreground/10 px-1.5 py-0.5 text-xs font-medium tabular-nums">{speed}×</span>
        </button>
      ) : (
        <span className="flex h-11 w-11 shrink-0 items-center justify-center" aria-hidden>
          <Kind className={cn("h-5 w-5", voice ? "text-primary-emphasis" : "text-foreground-secondary")} />
        </span>
      )}
      {src && (
        <audio
          ref={audio}
          src={src}
          preload="metadata"
          onPlay={() => setRunning(true)}
          onPause={() => setRunning(false)}
          onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
          onDurationChange={(e) => setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
          onEnded={(e) => {
            e.currentTarget.currentTime = 0
            setAt(0)
          }}
          onError={() => setUnplayable(true)}
        />
      )}
    </div>
  )
}
