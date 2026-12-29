"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { oneChannel, recordingType } from "@/lib/voice-note"

/** Clear speech, and under 512 KB for three minutes: WhatsApp shows a play button up to there. */
const BITS_PER_SECOND = 20_000
const TICK_MS = 100
/** How many bars the live level shows. */
const BARS = 40

/** "lost": the microphone went away. What was said until then can still be sent. */
type State = "idle" | "starting" | "recording" | "paused" | "lost"

interface Session {
  recorder: MediaRecorder
  chunks: Blob[]
  analyser: AnalyserNode
  release: () => void
}

/** What to tell someone whose microphone or camera didn't open. */
export function deviceProblem(err: unknown, device: "microphone" | "camera"): string {
  const name = err instanceof Error ? err.name : ""
  if (name === "NotAllowedError" || name === "SecurityError") {
    return `Your browser is blocking the ${device}. Allow it for this site in the browser's settings, then try again.`
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") return `No ${device} was found on this device.`
  if (name === "NotReadableError") return `Another app is using the ${device}. Close it, then try again.`
  return `Couldn't open the ${device}.`
}

/** Records the microphone. Leaving the chat stops it and drops the recording. */
export function useVoiceRecorder() {
  const [state, setState] = useState<State>("idle")
  const [ms, setMs] = useState(0)
  const [levels, setLevels] = useState<number[]>([])
  const session = useRef<Session | null>(null)
  /** Goes up on every start and stop: a permission answered too late is for nothing. */
  const turn = useRef(0)

  const cancel = useCallback(() => {
    turn.current++
    const s = session.current
    session.current = null
    if (s) {
      if (s.recorder.state !== "inactive") s.recorder.stop()
      s.release()
    }
    setState("idle")
    setMs(0)
    setLevels([])
  }, [])
  useEffect(() => cancel, [cancel])

  /** Resolves once it is recording; rejects with what to tell the user. */
  const start = useCallback(async () => {
    cancel()
    const mine = turn.current
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser can't record sound.")
    }
    setState("starting")
    // Made inside the tap, or an iPhone keeps it silent.
    const context = new AudioContext()
    let microphone: MediaStream | null = null
    const release = () => {
      microphone?.getTracks().forEach((track) => track.stop())
      if (context.state !== "closed") void context.close()
    }
    try {
      microphone = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (mine !== turn.current) return release()
      await context.resume()
      const recorder = new MediaRecorder(oneChannel(microphone, context), {
        mimeType: recordingType(),
        audioBitsPerSecond: BITS_PER_SECOND,
      })
      const analyser = context.createAnalyser()
      // As long as the time between two looks, so no sound falls in between.
      analyser.fftSize = 4096
      context.createMediaStreamSource(microphone).connect(analyser)
      const chunks: Blob[] = []
      recorder.ondataavailable = (e) => chunks.push(e.data)
      if (mine !== turn.current) return release()
      recorder.start()
      session.current = { recorder, chunks, analyser, release }
      setState("recording")
      // Pulled out, or taken by a phone call: it would go on recording silence.
      microphone.getAudioTracks()[0]?.addEventListener("ended", () => {
        if (mine !== turn.current || recorder.state === "inactive") return
        if (recorder.state === "recording") recorder.pause()
        setState("lost")
      })
    } catch (err) {
      release()
      if (mine !== turn.current) return
      setState("idle")
      throw new Error(deviceProblem(err, "microphone"))
    }
  }, [cancel])

  const pause = useCallback(() => {
    session.current?.recorder.pause()
    setState("paused")
  }, [])
  const resume = useCallback(() => {
    session.current?.recorder.resume()
    setState("recording")
  }, [])

  /** Stops and gives the recording; null when there is none. */
  const finish = useCallback(async (): Promise<Blob | null> => {
    const s = session.current
    if (!s) return null
    session.current = null
    // A microphone pulled out has already stopped it.
    if (s.recorder.state !== "inactive") {
      await new Promise<void>((done) => {
        s.recorder.onstop = () => done()
        s.recorder.stop()
      })
    }
    s.release()
    cancel()
    return s.chunks.some((c) => c.size) ? new Blob(s.chunks, { type: s.recorder.mimeType }) : null
  }, [cancel])

  useEffect(() => {
    if (state !== "recording") return
    let last = performance.now()
    const id = setInterval(() => {
      const now = performance.now()
      const passed = now - last
      last = now
      setMs((v) => v + passed)
      const analyser = session.current?.analyser
      if (!analyser) return
      const wave = new Uint8Array(analyser.fftSize)
      analyser.getByteTimeDomainData(wave)
      const loudest = wave.reduce((max, v) => Math.max(max, Math.abs(v - 128)), 0) / 128
      setLevels((prev) => [...prev, loudest].slice(-BARS))
    }, TICK_MS)
    return () => clearInterval(id)
  }, [state])

  return { state, seconds: Math.floor(ms / 1000), levels, start, pause, resume, finish, cancel }
}
