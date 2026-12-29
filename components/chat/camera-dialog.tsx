"use client"

import { useEffect, useRef, useState } from "react"
import { Camera } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { deviceProblem } from "@/hooks/use-voice-recorder"

/** Takes a photo with a computer's camera. A phone opens its own camera app instead. */
export function CameraDialog({ onPhoto, onClose }: { onPhoto: (file: File) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    let stream: MediaStream | null = null
    let here = true
    const stop = () => stream?.getTracks().forEach((track) => track.stop())
    const open = async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error()
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } } })
      if (!here) return stop()
      // Unplugged: the last picture would stay there as if it were live.
      stream.getVideoTracks()[0]?.addEventListener("ended", () => here && setProblem("The camera was disconnected. Connect it, then open this again."))
      if (video.current) video.current.srcObject = stream
    }
    open().catch((err) => here && setProblem(deviceProblem(err, "camera")))
    return () => {
      here = false
      stop()
    }
  }, [])

  const take = () => {
    const el = video.current
    if (!el) return
    const canvas = document.createElement("canvas")
    canvas.width = el.videoWidth
    canvas.height = el.videoHeight
    canvas.getContext("2d")?.drawImage(el, 0, 0)
    canvas.toBlob(
      (blob) => {
        if (!blob) return setProblem("Couldn't take the photo. Try again.")
        onPhoto(new File([blob], "photo.jpg", { type: "image/jpeg" }))
        onClose()
      },
      "image/jpeg",
      0.9,
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Take a photo</DialogTitle>
          <DialogDescription>You can add a caption before it is sent.</DialogDescription>
        </DialogHeader>
        {problem ? (
          <p role="alert" className="text-sm text-destructive">{problem}</p>
        ) : (
          <>
            <video ref={video} autoPlay playsInline muted onLoadedData={() => setReady(true)} className="aspect-video w-full rounded-md bg-black object-contain" />
            <Button className="h-12" disabled={!ready} onClick={take}>
              <Camera /> Take photo
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
