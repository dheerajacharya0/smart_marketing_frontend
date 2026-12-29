"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Download, Loader2, Mic, Music, Pause, Play } from "lucide-react"

import { clock } from "@/lib/clock"
import { cn } from "@/lib/utils"

const SPEEDS = [1, 1.5, 2]

/** One at a time: starting a second pauses the first. */
let playing: HTMLAudioElement | null = null

/** Drawn as one shape twice, the second cut off where it has got to. */
function Wave({ peaks, done }: { peaks: number[]; done: number }) {
  const shape = useMemo(
    () => peaks.map((p, i) => {
      const half = 1 + p * 9
      return `M${i * 4 + 1.5} ${10 - half}v${half * 2}`
    }).join(""),
    [peaks],
  )
  const wave = (
    <svg viewBox={`0 0 ${peaks.length * 4 - 1} 20`} preserveAspectRatio="none" className="h-5 w-full">
      <path d={shape} stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" fill="none" />
    </svg>
  )
  return (
    <span aria-hidden data-wave className="pointer-events-none absolute inset-x-0 top-0 h-5">
      <span className="absolute inset-0 text-foreground-secondary/40">{wave}</span>
      <span className="absolute inset-0 text-primary-emphasis" style={{ clipPath: `inset(0 ${100 - done * 100}% 0 0)` }}>{wave}</span>
      <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary-emphasis" style={{ left: `${done * 100}%` }} />
    </span>
  )
}

/** A voice message or sound file: play, move along it, and go faster. */
export function AudioPlayer({
  src,
  voice,
  loading,
  onLoad,
  peaks,
}: {
  /** Null until it has been fetched. */
  src: string | null
  voice?: boolean
  loading: boolean
  onLoad: () => void
  /** How loud each part is, 0 to 1; a plain line without it. */
  peaks?: number[] | null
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
      <span className="relative min-w-0 flex-1">
        {peaks && <Wave peaks={peaks} done={length ? at / length : 0} />}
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
          className={cn("relative block h-5 w-full cursor-pointer accent-primary", peaks && "opacity-0 focus-visible:opacity-60")}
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
