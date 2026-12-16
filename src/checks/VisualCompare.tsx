import { useEffect, useMemo, useRef, useState, type PointerEvent as Pointer } from 'react'
import { Columns2, Pencil, Scan, ScanLine, X } from 'lucide-react'
import { Modal } from '../ui'
import type { Run } from './run'
import type { Check } from './model'
import { actionName } from './model'
import {
  sampleDifferences,
  changesIn,
  areaOf,
  areaFraction,
  percentText,
  columns,
  rows,
  whole,
  type Area,
  type Sample,
} from './pixels'
import './visualCompare.css'

export type VisualNote = { bounds?: Area; summary: string }
type Props = {
  runs: Run[]
  titles: string[]
  action: number
  check: Check
  seek: (n: number) => void
  mark: (side: number, index: number, note: VisualNote) => void
}
const areas: { name: string; value: Area }[] = [
  { name: 'Whole frame', value: whole },
  { name: 'Top half', value: [0, 0, 480, 135] },
  { name: 'Bottom half', value: [0, 135, 480, 270] },
  { name: 'Left half', value: [0, 0, 240, 270] },
  { name: 'Right half', value: [240, 0, 480, 270] },
]
const actionLabel = (i: number) => (i ? 'Action ' + i : 'Start')
const point = (e: Pointer<HTMLElement>) => {
  const box = e.currentTarget.getBoundingClientRect()
  return [((e.clientX - box.left) * columns) / box.width, ((e.clientY - box.top) * rows) / box.height] as const
}

function Viewer({ runs, titles, action, check, seek, mark, close }: Props & { close: () => void }) {
  const [samples, set] = useState<Sample[]>([])
  const [progress, count] = useState(0)
  const [error, warn] = useState('')
  const [region, choose] = useState<Area>(whole)
  const [drag, updateDrag] = useState<Area>()
  const [picking, pick] = useState(false)
  const [split, wipe] = useState(50)
  const [overlay, show] = useState(false)
  const [threshold, filter] = useState(24)
  const [at, select] = useState(Math.min(action, runs[0].frames.length - 1, runs[1].frames.length - 1))
  const canvas = useRef<HTMLCanvasElement>(null)
  const start = useRef<readonly [number, number] | undefined>(undefined)
  const [left, right] = runs
  const n = Math.min(left.frames.length, right.frames.length)
  useEffect(() => {
    const job = new AbortController()
    sampleDifferences(left.frames, right.frames, job.signal, count)
      .then((data) => {
        if (!job.signal.aborted) {
          set(data)
          select((i) => (data.some((d) => d.index === i) ? i : data[0].index))
        }
      })
      .catch((e) => {
        if (!job.signal.aborted) warn((e as Error).message)
      })
    return () => job.abort()
  }, [left.frames, right.frames])
  const changes = useMemo(
    () => samples.map(({ index, pixels }) => ({ index, ...changesIn(pixels, threshold, region) })),
    [samples, threshold, region],
  )
  const selected = changes.find((d) => d.index === at)
  const first = changes.find((d) => d.count > 0)
  const sample = samples.find((s) => s.index === at)
  const active = drag || region
  const [x0, y0, x1, y1] = areaFraction(active)
  const spot = areas.find((a) => a.value.every((v, i) => region[i] === v))
  useEffect(() => {
    if (!sample || !overlay) return
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const image = ctx.createImageData(columns, rows)
    for (let j = 0; j < sample.pixels.length; j++) {
      const x = j % columns,
        y = Math.floor(j / columns)
      if (sample.pixels[j] < threshold || x < region[0] || x >= region[2] || y < region[1] || y >= region[3])
        continue
      image.data.set([255, 68, 129, 206], j * 4)
    }
    ctx.putImageData(image, 0, 0)
  }, [sample, threshold, overlay, region])
  function change(index: number) {
    select(index)
    seek(index)
  }
  function scope(value: Area) {
    choose(value)
    pick(false)
    start.current = undefined
    updateDrag(undefined)
  }
  function pointer(e: Pointer<HTMLDivElement>, commit = false) {
    if (!start.current) return
    const [a, b] = point(e)
    if (picking) {
      const next = areaOf(...start.current, a, b)
      if (commit) scope(next)
      else updateDrag(next)
    } else if (!overlay) wipe(Math.max(0, Math.min(100, Math.round((100 * a) / columns))))
    if (commit) start.current = undefined
  }
  function inspect(side: number) {
    if (!selected) return
    const bounds = selected.bounds
      ? areaFraction(selected.bounds)
      : spot?.name === 'Whole frame'
        ? undefined
        : areaFraction(region)
    const summary = [
      'Visual comparison · ' + titles.join(' vs ') + ' · ' + actionLabel(at),
      percentText(selected.percent) +
        ' of sampled pixels changed in ' +
        (spot?.name.toLowerCase() || 'the selected area') +
        ' at a color threshold of ' +
        threshold +
        '/255.',
    ].join('\n')
    close()
    mark(side, at, { bounds, summary })
  }
  return (
    <Modal title="Compare visuals" close={close} wide>
      <div className="vx-body">
        {error ? (
          <p role="alert">{error}</p>
        ) : !selected ? (
          <p role="status">
            Comparing frames locally · {progress} / {n}
          </p>
        ) : (
          <>
            <div className="vx-tools">
              <div className="vx-tabs" role="group" aria-label="View mode">
                <button aria-pressed={!overlay} onClick={() => show(false)}>
                  <Columns2 />
                  Slide
                </button>
                <button aria-pressed={overlay} onClick={() => show(true)}>
                  <ScanLine />
                  Highlight changes
                </button>
              </div>
              <label>
                Area
                <select
                  value={spot?.name || 'Selection'}
                  onChange={(e) => scope(areas.find((a) => a.name === e.target.value)?.value || whole)}
                >
                  {!spot && <option value="Selection">Selection</option>}
                  {areas.map((a) => (
                    <option key={a.name}>{a.name}</option>
                  ))}
                </select>
              </label>
              <button className="ml-btn" aria-pressed={picking} onClick={() => pick(!picking)}>
                {picking ? <X /> : <Scan />}
                {picking ? 'Cancel selection' : 'Select area'}
              </button>
            </div>
            <div className="vx-stage">
              <div
                className={'vx-frame' + (picking ? ' pick' : overlay ? ' mask' : '')}
                onPointerDown={(e) => {
                  if (e.button !== 0 || !e.isPrimary) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  start.current = point(e)
                  pointer(e)
                }}
                onPointerMove={(e) => {
                  if (e.isPrimary) pointer(e)
                }}
                onPointerUp={(e) => {
                  if (e.isPrimary) pointer(e, true)
                }}
                onLostPointerCapture={() => {
                  start.current = undefined
                  updateDrag(undefined)
                }}
              >
                <img alt={titles[1] + ' · ' + actionLabel(at)} draggable={false} src={right.frames[at].image} />
                {overlay ? (
                  <canvas ref={canvas} width={columns} height={rows} aria-label="Changed pixels in pink" />
                ) : (
                  <>
                    <img
                      draggable={false}
                      alt={titles[0] + ' · ' + actionLabel(at)}
                      style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}
                      src={left.frames[at].image}
                    />
                    <i className="vx-divider" style={{ left: split + '%' }} />
                  </>
                )}
                {(drag || spot?.name !== 'Whole frame') && (
                  <i
                    className="vx-area"
                    style={{
                      left: x0 * 100 + '%',
                      top: y0 * 100 + '%',
                      width: (x1 - x0) * 100 + '%',
                      height: (y1 - y0) * 100 + '%',
                    }}
                  />
                )}
              </div>
              {picking ? (
                <small>
                  Drag over the picture to isolate part of the scene. Everything outside the box is ignored.
                </small>
              ) : overlay ? (
                <small>
                  Pink marks changed pixels in the new frame.
                  {spot?.name !== 'Whole frame' ? ' The darker area is outside your selection.' : ''}
                </small>
              ) : (
                <div className="vx-slide">
                  <span>{titles[0]}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    aria-label="Saved frame coverage"
                    value={split}
                    onChange={(e) => wipe(+e.target.value)}
                  />
                  <span>{titles[1]}</span>
                </div>
              )}
            </div>
            <div className="vx-stats">
              <div>
                <b>{at ? actionLabel(at) + ' · ' + actionName(check.steps[at - 1]) : 'Starting frame'}</b>
                <strong role="status">{percentText(selected.percent)} changed</strong>
                <small>
                  {selected.count.toLocaleString()} of {selected.total.toLocaleString()} pixels in{' '}
                  {spot?.name.toLowerCase() || 'selection'}
                </small>
              </div>
              <div className="vx-sensitivity">
                <label>
                  Color threshold · {threshold}
                  <input
                    type="range"
                    aria-label="Color threshold"
                    min={1}
                    max={255}
                    value={threshold}
                    onChange={(e) => filter(+e.target.value)}
                  />
                </label>
                <small>Increase to ignore small differences.</small>
              </div>
            </div>
            <div className="vx-strip" role="group" aria-label="Changes by action">
              {changes.map((d) => (
                <button
                  key={d.index}
                  title={actionLabel(d.index) + ' · ' + percentText(d.percent) + ' changed'}
                  aria-label={actionLabel(d.index) + ' · ' + percentText(d.percent) + ' changed'}
                  aria-pressed={d.index === at}
                  onClick={() => change(d.index)}
                >
                  <i style={{ height: d.count ? Math.max(3, d.percent * 0.25) : 0 }} />
                  <span>{d.index || 'Start'}</span>
                </button>
              ))}
            </div>
            <div className="vx-tools">
              {first ? (
                <button className="ml-link" onClick={() => change(first.index)}>
                  First visual change · {actionLabel(first.index)}
                </button>
              ) : (
                <b>No visual change found in this area.</b>
              )}
              {selected.bounds && (
                <button className="ml-link" onClick={() => scope(selected.bounds!)}>
                  Fit area to changes
                </button>
              )}
            </div>
            {left.frames.length !== right.frames.length && (
              <small>One run ended earlier. Only the {samples.length} shared frames are shown.</small>
            )}
            <small>
              Compares 480 × 270 snapshots after matching actions. A pixel counts if any color channel differs by
              at least the threshold. Animation and compression can affect the result.
            </small>
            <div className="ml-actions">
              <button className="ml-btn" onClick={close}>
                Back to checks
              </button>
              {titles.map((title, i) => (
                <button key={title} className="ml-btn" onClick={() => inspect(i)}>
                  <Pencil />
                  {i ? 'Mark new frame' : 'Mark saved frame'}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
export function VisualCompare(props: Props) {
  const [open, show] = useState(false)
  return (
    <>
      <button type="button" className="ml-btn vx-open" onClick={() => show(true)}>
        <Columns2 />
        Compare visuals
      </button>
      {open && <Viewer {...props} close={() => show(false)} />}
    </>
  )
}
