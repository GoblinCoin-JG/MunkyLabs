import { useEffect, useRef, useState, type RefObject } from 'react'
import { Camera, Download } from 'lucide-react'
import type { GameStatus } from '../engine'
import { DirectorDialog } from './FrameEditor'
import { capture, saveFile } from './drawing'

type Sample = { at: number; state: GameStatus }
type Clip = { video: Blob; samples: Sample[]; duration: number }
const maxSeconds = 90

// A recorder can stop before its encoder produces a frame. Such a blob can
// contain a valid WebM header but nothing a video element can display.
function canPlay(video: Blob) {
  return new Promise<boolean>((resolve) => {
    const probe = document.createElement('video')
    const url = URL.createObjectURL(video)
    const timeout = window.setTimeout(() => finish(false), 4000)
    function finish(ok: boolean) {
      window.clearTimeout(timeout)
      probe.onloadeddata = probe.onerror = null
      probe.removeAttribute('src')
      probe.load()
      URL.revokeObjectURL(url)
      resolve(ok)
    }
    probe.onloadeddata = () => finish(!!probe.videoWidth && !!probe.videoHeight)
    probe.onerror = () => finish(false)
    probe.preload = 'auto'
    probe.src = url
  })
}

/** Only built-in games supply a synchronized trace for restoring frame locations. */
export function useRecorder(
  canvas: RefObject<HTMLCanvasElement | null>,
  snapshot?: () => GameStatus,
  source?: unknown,
) {
  const active = useRef<{ recorder: MediaRecorder; finish: () => void; cancel: () => void } | null>(null)
  const [clip, setClip] = useState<Clip>()
  const [elapsed, setElapsed] = useState<number>()
  const [finishing, setFinishing] = useState(false)
  const [review, setReview] = useState(false)
  const [error, setError] = useState('')
  function start(audio?: MediaStreamTrack) {
    if (!canvas.current || active.current) {
      audio?.stop()
      return
    }
    setError('')
    let stream: MediaStream | undefined
    try {
      const mimeType = [
        audio ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8',
        'video/webm',
        'video/mp4',
      ].find((t) => MediaRecorder.isTypeSupported(t))
      // The game intentionally idles between inputs. A fixed-size recording surface
      // emits frames even then, and avoids codec resets when the studio is resized.
      const game = canvas.current
      const surface = document.createElement('canvas')
      const ratio = Math.min(1, 1280 / Math.max(game.width, game.height))
      surface.width = Math.max(2, 2 * Math.floor((game.width * ratio) / 2))
      surface.height = Math.max(2, 2 * Math.floor((game.height * ratio) / 2))
      const context = surface.getContext('2d', { alpha: false })!
      stream = surface.captureStream(24)
      const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack
      const copy = () => {
        context.drawImage(game, 0, 0, surface.width, surface.height)
        track.requestFrame?.()
      }
      if (audio) stream.addTrack(audio)
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 })
      const frames: Blob[] = []
      const samples: Sample[] = snapshot ? [{ at: 0, state: snapshot() }] : []
      const origin = performance.now()
      let stoppedAt: number | undefined
      // On a cold start the encoder can take seconds to deliver its first
      // video chunk. Freeze input at Stop and let it finish that last frame.
      // No game pixels or audio from after Stop are added to the clip.
      const flush = () => {
        clearInterval(interval)
        if (recorder.state !== 'inactive') recorder.stop()
      }
      const finish = () => {
        if (stoppedAt !== undefined) return
        stoppedAt = performance.now()
        if (audio) audio.enabled = false
        setFinishing(true)
        if (frames.length >= 2) flush()
      }
      const cancel = () => {
        flush()
        recorder.stream.getTracks().forEach((t) => t.stop())
      }
      recorder.ondataavailable = (e) => {
        if (e.data.size) frames.push(e.data)
        if (stoppedAt !== undefined && frames.length >= 2) flush()
      }
      recorder.onstop = async () => {
        stream?.getTracks().forEach((track) => track.stop())
        if (active.current?.recorder !== recorder) return
        clearInterval(interval)
        const video = new Blob(frames, { type: recorder.mimeType || mimeType })
        const duration = ((stoppedAt ?? performance.now()) - origin) / 1000
        const playable = video.size && (await canPlay(video))
        if (active.current?.recorder !== recorder) return
        active.current = null
        setElapsed(undefined)
        setFinishing(false)
        if (!playable) {
          setError('No playable frames recorded. Try recording again for at least two seconds.')
          return
        }
        setClip({ video, duration, samples })
        setReview(true)
      }
      recorder.start(250)
      copy()
      setElapsed(0)
      const interval = window.setInterval(() => {
        if (stoppedAt !== undefined) {
          if (performance.now() - stoppedAt >= 4000) return flush()
          // Some browsers only emit a frame on a paint.
          context.drawImage(surface, 0, 0, 1, 1, 0, 0, 1, 1)
          track.requestFrame?.()
          return
        }
        copy()
        const at = (performance.now() - origin) / 1000
        if (snapshot) samples.push({ at, state: snapshot() })
        setElapsed(Math.floor(at))
        if (at >= maxSeconds) stop()
      }, 1000 / 24)
      active.current = { recorder, finish, cancel }
    } catch {
      stream?.getTracks().forEach((track) => track.stop())
      audio?.stop()
      setError('Recording is unavailable in this browser. You can still capture frames.')
    }
  }
  function stop() {
    active.current?.finish()
  }
  useEffect(() => {
    setClip(undefined)
    setFinishing(false)
    setReview(false)
    setElapsed(undefined)
    setError('')
    return () => {
      active.current?.cancel()
      active.current = null
    }
  }, [source])
  return { elapsed, finishing, start, stop, clip, review, setReview, error, setError }
}

type Props = {
  clip: Clip
  title: string
  close: () => void
} & (
  | { edit: (image: string, state: GameStatus) => void; editFrame?: never }
  | { editFrame: (image: string) => void; edit?: never }
)

export function ClipReview({ clip, title, close, edit, editFrame }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)
  const [time, setTime] = useState(0)
  useEffect(() => {
    const url = URL.createObjectURL(clip.video)
    video.current!.src = url
    return () => URL.revokeObjectURL(url)
  }, [clip])
  function captureFrame() {
    const v = video.current!
    v.pause()
    if (editFrame) return editFrame(capture(v))
    const sample = clip.samples.reduce((a, b) =>
      Math.abs(a.at - v.currentTime) < Math.abs(b.at - v.currentTime) ? a : b,
    )
    edit(capture(v), sample.state)
  }
  return (
    <DirectorDialog title="Review recording" close={close}>
      <div className="md-artboard">
        {error && <p>Preview unavailable. Try downloading the clip.</p>}
        <video
          ref={video}
          controls
          playsInline
          onError={() => setError(true)}
          onLoadedData={() => setReady(true)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        />
      </div>
      <div className="md-clip">
        <input
          type="range"
          min={0}
          max={clip.duration}
          step={0.04}
          value={time}
          disabled={!ready}
          aria-label="Scrub recording"
          onChange={(e) => {
            const v = video.current!
            v.pause()
            v.currentTime = Number(e.target.value)
            setTime(v.currentTime)
          }}
        />
        <span>Mark up any frame. Download to keep this clip before leaving Playtest or recording again.</span>
      </div>
      <footer className="md-row">
        <button
          className="md-btn md-bordered"
          onClick={() => saveFile(clip.video, title + (clip.video.type.includes('mp4') ? '.mp4' : '.webm'))}
        >
          <Download /> Download clip
        </button>
        <button disabled={!ready} className="md-btn md-primary" onClick={captureFrame}>
          <Camera /> Mark up frame
        </button>
      </footer>
    </DirectorDialog>
  )
}
