import { useDialog } from '../navigation'
import { useEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react'
import {
  ArrowUpRight,
  Scan,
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
import { pickObject, type CartridgeScene, type SceneObject } from '../engine/cartridge'
import type { Cartridge } from '../engine/cartridge/guide'
import { targetAt, type ScreenTarget } from '../engine/cartridge/targets'
import { describePin, screenLink, type Pin } from './links'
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
  const ref = useDialog()
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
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
  scene?: CartridgeScene
  targets?: ScreenTarget[]
  source?: Cartridge
  gameId?: string
  initial: Beat
  game?: GameConfig
  isNew: boolean
  // A playtest can prepare a game brief without saving a storyboard beat.
  playtest?: { title: string; legend: string; canRevise: boolean }
  images?: { image: string; title: string }[]
  save: (beat: Beat, send: boolean) => void
  close: () => void
}

export function FrameEditor({
  initial,
  game,
  isNew,
  images,
  save,
  close,
  scene,
  gameId,
  targets,
  source,
  playtest,
}: Props) {
  const [title, setTitle] = useState(initial.title)
  const [notes, setNotes] = useState(initial.notes)
  const [waypoint, setWaypoint] = useState(initial.waypoint ?? false)
  const [picking, pick] = useState(!!scene || !!targets?.length)
  const [pin, pointAt] = useState<Pin>()
  const choosePoint = (x: number, y: number, area?: ScreenTarget) => {
    pointAt({ x: Math.round(x), y: Math.round(y), area, link: screenLink(source, area) })
    pick(false)
  }
  const [selected, select] = useState<{ object: SceneObject; x: number; y: number }>()
  const [miss, missed] = useState(false)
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
    if (picking && targets) {
      const [x, y] = point(e)
      choosePoint(x * 960, y * 540, targetAt(targets, x * 960, y * 540))
      return
    }
    if (picking && scene) {
      const [x, y] = point(e)
      const object = pickObject(scene, x * 960, y * 540)
      missed(!object)
      if (object) {
        select({ object, x, y })
        pick(false)
      }
      return
    }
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
  const coords = (values: number[]) => '(' + values.map((n) => Number(n.toFixed(3))).join(', ') + ')'
  function commit(send: boolean) {
    try {
      const image = marks.length ? canvas.current!.toDataURL('image/webp', 0.91) : base
      save(
        {
          ...initial,
          subject:
            scene && selected && gameId
              ? { game: gameId, object: selected.object.id, layout: selected.object.system }
              : pin?.area && gameId
                ? {
                    game: gameId,
                    object: pin.area.id,
                    screen: { x: pin.x, y: pin.y, entry: pin.link?.entry, cell: pin.link?.cell },
                  }
                : initial.subject,
          title: title.trim() || initial.title || 'Untitled beat',
          notes:
            scene && selected
              ? [
                  notes.trim(),
                  'Selected object ' +
                    selected.object.id +
                    ' (' +
                    selected.object.shape +
                    (selected.object.model ? ' ' + selected.object.model : '') +
                    (selected.object.system ? ', layout ' + selected.object.system : '') +
                    ') at pixel ' +
                    Math.round(selected.x * 960) +
                    ', ' +
                    Math.round(selected.y * 540) +
                    ' on a 960 × 540 frame.',
                  'World position ' +
                    coords(selected.object.position) +
                    ', size ' +
                    coords(selected.object.size) +
                    ', rotation ' +
                    coords(selected.object.rotation) +
                    ' radians.',
                  'Camera at ' +
                    coords(scene.camera.eye) +
                    ' looking toward ' +
                    coords(scene.camera.target) +
                    ', ' +
                    Number(scene.camera.fov.toFixed(1)) +
                    '° field of view.',
                ]
                  .filter(Boolean)
                  .join('\n')
              : pin
                ? [notes.trim(), describePin(pin)].filter(Boolean).join('\n')
                : notes.trim(),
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
    <DirectorDialog
      close={close}
      title={playtest?.title || (isNew ? 'Direct this moment' : 'Edit storyboard beat')}
    >
      {playtest?.legend && <div className="pc-legend">{playtest.legend}</div>}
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
              <div className="md-picture">
                <canvas
                  ref={canvas}
                  onPointerDown={start}
                  aria-label="Annotate the captured frame"
                  onPointerMove={move}
                  onPointerUp={finish}
                  onPointerCancel={() => setDraft(undefined)}
                />
                {pin && !picking && (
                  <>
                    {pin.area && (
                      <span
                        className="md-pin-area"
                        style={{
                          left: pin.area.x / 9.6 + '%',
                          top: pin.area.y / 5.4 + '%',
                          width: pin.area.w / 9.6 + '%',
                          height: pin.area.h / 5.4 + '%',
                        }}
                      />
                    )}
                    <span className="md-pin-point" style={{ left: pin.x / 9.6 + '%', top: pin.y / 5.4 + '%' }} />
                  </>
                )}
              </div>
            )}
          </div>
          <div className="md-row md-mark-tools" role="toolbar" aria-label="Markup">
            {(scene || targets) && (
              <button
                className="md-btn md-square"
                title={scene ? 'Select scene object' : 'Select 2D target'}
                aria-label={scene ? 'Select scene object' : 'Select 2D target'}
                aria-pressed={picking}
                onClick={() => {
                  pick(true)
                  missed(false)
                }}
              >
                <Scan />
              </button>
            )}
            {tools.map(([key, Icon, label]) => (
              <button
                key={key}
                aria-pressed={!picking && tool === key}
                title={label}
                aria-label={label}
                onClick={() => {
                  pick(false)
                  missed(false)
                  setTool(key)
                }}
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
      {targets && (
        <div className="md-inspect md-pin" role="status">
          <Scan />
          {picking ? (
            <span>
              {targets.length
                ? 'Select a target or point in the frame.'
                : 'Click a point to include its location.'}
            </span>
          ) : pin ? (
            <span>
              <b>{pin.area?.id || 'Point'}</b> · {pin.x}, {pin.y} px
              {pin.link ? ' · ' + pin.link.label : pin.area?.system ? ' · No matching game data' : ''}
            </span>
          ) : (
            <span>Choose Select 2D target to include a location.</span>
          )}
          {!!targets.length && (
            <select
              aria-label="Visible 2D targets"
              value={!picking && pin?.area ? pin.area.id : ''}
              onChange={(e) => {
                const area = targets.find((t) => t.id === e.target.value)
                if (!area) {
                  pointAt(undefined)
                  pick(true)
                  return
                }
                const x = Math.max(0, Math.min(960, area.x + area.w / 2))
                const y = Math.max(0, Math.min(540, area.y + area.h / 2))
                choosePoint(x, y, area)
              }}
            >
              <option value="">Choose target</option>
              {targets
                .filter((a) => a.x + a.w > 0 && a.x < 960 && a.y + a.h > 0 && a.y < 540)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id}
                  </option>
                ))}
            </select>
          )}
          {pin && !picking && (
            <button className="md-btn md-square" aria-label="Clear selection" onClick={() => pointAt(undefined)}>
              <X />
            </button>
          )}
        </div>
      )}
      {scene && (
        <div className="md-inspect" role="status">
          <Scan />
          {picking ? (
            miss ? (
              'No object here. Try another spot or choose a drawing tool.'
            ) : (
              'Select an object to include its location, or choose a drawing tool.'
            )
          ) : selected ? (
            <>
              <span>
                <b>{selected.object.id}</b> · {selected.object.shape} {selected.object.model}{' '}
                {selected.object.system && '· ' + selected.object.system} ·{' '}
                {selected.object.position.map((v) => Number(v.toFixed(2))).join(', ')}
              </span>
              <button className="md-btn md-square" aria-label="Clear selection" onClick={() => select(undefined)}>
                <X />
              </button>
            </>
          ) : (
            'Choose Select scene object to include 3D coordinates.'
          )}
        </div>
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
        {game && sameWorld(initial, game) && (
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
        {(!playtest || playtest.canRevise) && (
          <button disabled={!!base && !image} className="md-btn md-bordered" onClick={() => commit(true)}>
            <Sparkles /> {playtest ? 'Prepare revision' : 'Save & ask Codex'}
          </button>
        )}
        <button disabled={!!base && !image} className="md-btn md-primary" onClick={() => commit(false)}>
          <Check />
          {isNew ? 'Add to storyboard' : 'Save beat'}
        </button>
      </footer>
    </DirectorDialog>
  )
}
