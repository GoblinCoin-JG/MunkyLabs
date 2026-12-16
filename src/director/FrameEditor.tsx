import { useEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react'
import {
  ArrowUpRight,
  Check,
  Circle,
  Download,
  ImagePlus,
  MapPin,
  Pencil,
  Redo2,
  Sparkles,
  Square,
  Undo2,
  X,
} from 'lucide-react'
import type { GameConfig } from '../engine'
import { sameWorld, type Beat, type Mark } from './types'
import { capture, drawPhoto, saveFile } from './drawing'

export function DirectorDialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      className="md-dialog"
    >
      <header className="md-row">
        <strong>{title}</strong>
        <button aria-label="Close" className="md-btn md-square" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  )
}

const tools = [
  ['pen', Pencil, 'Draw'],
  ['arrow', ArrowUpRight, 'Arrow'],
  ['circle', Circle, 'Ellipse'],
  ['box', Square, 'Rectangle'],
] as const
const colors = ['#ff532b', '#ffdc35', '#146cf3', '#ffffff', '#242729']

type Props = {
  initial: Beat
  game: GameConfig
  isNew: boolean
  images?: { image: string; title: string }[]
  save: (beat: Beat, send: boolean) => void
  close: () => void
}

export function FrameEditor({ initial, game, isNew, images, save, close }: Props) {
  const [title, setTitle] = useState(initial.title)
  const [notes, setNotes] = useState(initial.notes)
  const [waypoint, setWaypoint] = useState(initial.waypoint ?? false)
  const [tool, setTool] = useState<Mark['kind']>('pen')
  const [color, setColor] = useState(colors[0])
  const [marks, setMarks] = useState<Mark[]>(initial.marks || [])
  const [redo, setRedo] = useState<Mark[]>([])
  const [image, setImage] = useState<HTMLImageElement>()
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<Mark>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [base, setBase] = useState(initial.raw || initial.image)
  async function addImage(file: File) {
    const url = URL.createObjectURL(file)
    try {
      const added = new Image()
      added.src = url
      await added.decode()
      setError('')
      setBase(capture(added))
    } catch {
      setError('Unable to read that file. Try another image.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  useEffect(() => {
    if (!base) return
    const img = new Image()
    img.onload = () => setImage(img)
    img.onerror = () => setError('The source image could not be loaded.')
    img.src = base
    return () => {
      img.onload = img.onerror = null
    }
  }, [base])
  useEffect(() => {
    if (image && canvas.current) drawPhoto(canvas.current, image, draft ? [...marks, draft] : marks)
  }, [image, marks, draft])
  function point(e: PointerEvent<HTMLCanvasElement>) {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect()
    return [
      Math.min(1, Math.max(0, (e.clientX - left) / width)),
      Math.min(1, Math.max(0, (e.clientY - top) / height)),
    ]
  }
  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (!image || e.button !== 0 || !e.isPrimary) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDraft({ kind: tool, color, points: point(e) })
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const p = point(e)
    setDraft(
      (prev) =>
        prev && { ...prev, points: [...(prev.kind === 'pen' ? prev.points : prev.points.slice(0, 2)), ...p] },
    )
  }
  function finish(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary || !draft) return
    setMarks((prev) => [...prev, draft])
    setRedo([])
    setDraft(undefined)
  }
  function commit(send: boolean) {
    try {
      const image = marks.length ? canvas.current!.toDataURL('image/webp', 0.91) : base
      save(
        {
          ...initial,
          title: title.trim() || initial.title || 'Untitled beat',
          notes: notes.trim(),
          image,
          raw: marks.length ? base : undefined,
          marks,
          waypoint,
        },
        send,
      )
    } catch {
      setError('Save failed. Try a local image instead.')
    }
  }
  function download() {
    try {
      canvas.current?.toBlob((b) => b && saveFile(b, (title || 'frame') + '.png'))
    } catch {
      setError('Cannot download this image. Try a local image instead.')
    }
  }
  return (
    <DirectorDialog close={close} title={isNew ? 'Direct this moment' : 'Edit storyboard beat'}>
      {!base ? (
        <div className="md-pick">
          <label className="md-btn md-bordered">
            <ImagePlus /> Upload reference
            <input
              type="file"
              accept="image/*"
              aria-label="Upload reference"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void addImage(file)
              }}
            />
          </label>
          {!!images?.length && (
            <>
              <span>or choose a canvas image</span>
              <div className="md-row">
                {images.map((item, i) => (
                  <button
                    key={i}
                    title={item.title}
                    onClick={() => {
                      setError('')
                      setBase(item.image)
                    }}
                  >
                    <img src={item.image} alt={item.title} />
                  </button>
                ))}
              </div>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      ) : (
        <>
          <div className="md-artboard">
            {error ? (
              <p role="alert">{error}</p>
            ) : (
              <canvas
                ref={canvas}
                onPointerDown={start}
                aria-label="Annotate the captured frame"
                onPointerMove={move}
                onPointerUp={finish}
                onPointerCancel={() => setDraft(undefined)}
              />
            )}
          </div>
          <div className="md-row md-mark-tools" role="toolbar" aria-label="Markup">
            {tools.map(([key, Icon, label]) => (
              <button
                key={key}
                aria-pressed={tool === key}
                title={label}
                aria-label={label}
                onClick={() => setTool(key)}
                className="md-btn md-square"
              >
                <Icon />
              </button>
            ))}
            <i />
            <div className="md-row">
              {colors.map((c) => (
                <button
                  key={c}
                  aria-label={'Ink ' + c}
                  aria-pressed={color === c}
                  onClick={() => setColor(c)}
                  className="md-swatch"
                  style={{ background: c }}
                />
              ))}
            </div>
            <i />
            <button
              disabled={!marks.length}
              className="md-btn md-square"
              title="Undo mark"
              aria-label="Undo mark"
              onClick={() => {
                setRedo([...redo, marks[marks.length - 1]])
                setMarks(marks.slice(0, -1))
              }}
            >
              <Undo2 />
            </button>
            <button
              disabled={!redo.length}
              className="md-btn md-square"
              title="Redo mark"
              aria-label="Redo mark"
              onClick={() => {
                setMarks([...marks, redo[redo.length - 1]])
                setRedo(redo.slice(0, -1))
              }}
            >
              <Redo2 />
            </button>
            <button
              className="md-btn md-square"
              title="Download PNG"
              aria-label="Download PNG"
              disabled={!image}
              onClick={download}
            >
              <Download />
            </button>
          </div>
        </>
      )}
      <div className="md-form">
        <input
          aria-label="Beat title"
          maxLength={100}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Name this beat"
        />
        <textarea
          aria-label="Direction"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="What happens here? Give Codex direction for this moment…"
        />
        {sameWorld(initial, game) && (
          <label className="md-row">
            <input type="checkbox" checked={waypoint} onChange={(e) => setWaypoint(e.target.checked)} />
            Use as a mission waypoint
            <span className="md-row md-coords">
              <MapPin />
              {[initial.state!.x, initial.state!.y, initial.state!.z].map((n) => Math.round(n)).join(' · ')}
            </span>
          </label>
        )}
      </div>
      <footer className="md-row">
        <button disabled={!!base && !image} className="md-btn md-bordered" onClick={() => commit(true)}>
          <Sparkles /> Save &amp; ask Codex
        </button>
        <button disabled={!!base && !image} className="md-btn md-primary" onClick={() => commit(false)}>
          <Check />
          {isNew ? 'Add to storyboard' : 'Save beat'}
        </button>
      </footer>
    </DirectorDialog>
  )
}
