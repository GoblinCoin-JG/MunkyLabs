import { useEffect, useRef, useState, type RefObject } from 'react'
import { Camera, Download } from 'lucide-react'
import type { GameStatus } from '../engine'
import { DirectorDialog } from './FrameEditor'
import { capture, saveFile } from './drawing'

type Sample = { at: number; state: GameStatus }
type Clip = { video: Blob; samples: Sample[]; duration: number }
const maxSeconds = 90

/** Keep the recording in memory, including a synchronized trace for restoring each frame's location. */
export function useRecorder(canvas: RefObject<HTMLCanvasElement | null>, snapshot: () => GameStatus) {
  const active = useRef<{ recorder: MediaRecorder; interval: number } | null>(null)
  const [clip, setClip] = useState<Clip>()
  const [elapsed, setElapsed] = useState<number>()
  const [review, setReview] = useState(false)
  const [error, setError] = useState('')
  function start() {
    if (!canvas.current || active.current) return
    setError('')
    let stream: MediaStream | undefined
    try {
      const mimeType = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      )
      // The game intentionally idles between inputs. A fixed-size recording surface
      // emits frames even then, and avoids codec resets when the studio is resized.
      const game = canvas.current
      const surface = document.createElement('canvas')
      const ratio = Math.min(1, 1280 / Math.max(game.width, game.height))
      surface.width = Math.max(2, 2 * Math.floor((game.width * ratio) / 2))
      surface.height = Math.max(2, 2 * Math.floor((game.height * ratio) / 2))
      const context = surface.getContext('2d', { alpha: false })!
      const copy = () => context.drawImage(game, 0, 0, surface.width, surface.height)
      stream = surface.captureStream(24)
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 })
      const frames: Blob[] = []
      const samples: Sample[] = [{ at: 0, state: snapshot() }]
      const origin = performance.now()
      recorder.ondataavailable = (e) => {
        if (e.data.size) frames.push(e.data)
      }
      recorder.onstop = () => {
        stream?.getTracks().forEach((track) => track.stop())
        if (active.current?.recorder !== recorder) return
        clearInterval(active.current.interval)
        active.current = null
        setElapsed(undefined)
        if (!frames.length) {
          setError('No frames recorded. Try a longer clip.')
          return
        }
        const video = new Blob(frames, { type: recorder.mimeType || mimeType })
        setClip({ video, duration: (performance.now() - origin) / 1000, samples })
        setReview(true)
      }
      recorder.start()
      copy()
      setElapsed(0)
      const interval = window.setInterval(() => {
        copy()
        const at = (performance.now() - origin) / 1000
        samples.push({ at, state: snapshot() })
        setElapsed(Math.floor(at))
        if (at >= maxSeconds && recorder.state !== 'inactive') recorder.stop()
      }, 1000 / 24)
      active.current = { recorder, interval }
    } catch {
      stream?.getTracks().forEach((track) => track.stop())
      setError('Recording is unavailable in this browser. You can still capture frames.')
    }
  }
  function stop() {
    const r = active.current?.recorder
    if (r && r.state !== 'inactive') r.stop()
  }
  useEffect(
    () => () => {
      if (active.current) {
        clearInterval(active.current.interval)
        stop()
        active.current = null
      }
    },
    [],
  )
  return { elapsed, start, stop, clip, review, setReview, error, setError }
}

type Props = {
  clip: Clip
  title: string
  close: () => void
  edit: (image: string, state: GameStatus) => void
}

export function ClipReview({ clip, title, close, edit }: Props) {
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
