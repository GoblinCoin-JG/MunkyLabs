import { useState, useEffect, useRef, useMemo } from 'react'
import { Pause, Play, Plus, RotateCcw, Trash2 } from 'lucide-react'
import type { Cartridge } from '../engine/cartridge'
import {
  clipFrame,
  frameRect,
  maxCells,
  maxClips,
  readSheet,
  validClipName,
  type SpriteSheet,
  type SpriteClip,
} from '../engine/cartridge/sheets'
import { Icon, Modal } from '../ui'
import './animation.css'

type Art = NonNullable<Cartridge['assets']>[number]
type Props = { art: Art; close: () => void; apply: (sheet?: SpriteSheet) => void }
const startClip = (name: string, to: number): SpriteClip => ({ name, from: 1, to, fps: 8, mode: 'loop' })
const full = (n: number, max: number) => Number.isInteger(n) && n > 0 && n <= max

function Monitor({
  image,
  clip,
  sheet,
  frame,
  playing,
  start,
  seek,
}: {
  image: HTMLImageElement
  clip: SpriteClip
  sheet: SpriteSheet
  frame: number
  playing: boolean
  start: (mode: boolean) => void
  seek: (n: number) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [x, y, width, height] = frameRect(image.naturalWidth, image.naturalHeight, sheet, frame)
  useEffect(() => {
    const g = canvas.current?.getContext('2d')
    if (!g) return
    g.clearRect(0, 0, width, height)
    g.drawImage(image, x, y, width, height, 0, 0, width, height)
  }, [image, x, y, width, height])
  const nth = useRef(frame)
  nth.current = frame
  useEffect(() => {
    if (!playing || clip.from === clip.to) return
    const since = performance.now() - ((nth.current - clip.from) * 1000) / clip.fps
    let tick = 0
    const paint = (now: number) => {
      const next = clipFrame(clip, (now - since) / 1000)
      if (next !== nth.current) seek(next)
      if (next === clip.to && clip.mode === 'once') start(false)
      else tick = requestAnimationFrame(paint)
    }
    tick = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(tick)
  }, [playing, clip, start, seek])
  const position = (n: number) => {
    start(false)
    seek(n)
  }
  return (
    <div className="sa-player">
      <div className="sa-monitor sa-board">
        <canvas ref={canvas} aria-label="Animation preview" width={width} height={height} />
      </div>
      <div className="sa-scrub">
        <Icon
          title={playing ? 'Pause animation' : 'Play animation'}
          disabled={clip.to === clip.from}
          onClick={() => {
            if (!playing && clip.mode === 'once' && frame === clip.to) seek(clip.from)
            start(!playing)
          }}
        >
          {playing ? <Pause /> : <Play />}
        </Icon>
        <input
          type="range"
          min={clip.from}
          max={clip.to}
          value={frame}
          aria-label="Preview frame"
          onChange={(e) => position(Number(e.target.value))}
        />
        <Icon title="First frame" onClick={() => position(clip.from)}>
          <RotateCcw />
        </Icon>
      </div>
      <small>
        Frame {frame} · {width} × {height} px
      </small>
    </div>
  )
}

export function AnimationEditor({ art, close, apply }: Props) {
  const [picture, load] = useState<HTMLImageElement>()
  const [error, show] = useState(false)
  const [sheet, set] = useState<SpriteSheet>(art.sheet ?? { columns: 4, rows: 1, clips: [startClip('Idle', 4)] })
  const [idx, select] = useState(0)
  const [playing, start] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [now, seek] = useState(sheet.clips[0].from)
  const [anchor, pick] = useState<number>()
  const [confirm, ask] = useState(false)
  useEffect(() => {
    const el = new Image()
    el.onload = () => {
      if (!art.sheet) {
        const across = el.naturalWidth >= el.naturalHeight
        const ratio = across ? el.naturalWidth / el.naturalHeight : el.naturalHeight / el.naturalWidth
        const n = Math.min(32, Math.max(2, Math.round(ratio)))
        const grid =
          ratio < 1.5 ? { columns: 2, rows: 2 } : across ? { columns: n, rows: 1 } : { columns: 1, rows: n }
        set({ ...grid, clips: [startClip('Idle', grid.columns * grid.rows)] })
      }
      load(el)
    }
    el.onerror = () => show(true)
    el.src = art.image
    return () => {
      el.onload = null
      el.onerror = null
    }
  }, [art])
  const { columns, rows, clips } = sheet
  const total = columns * rows
  const clip = clips[idx]
  const width = picture?.naturalWidth || 1,
    height = picture?.naturalHeight || 1
  const validGrid =
    full(columns, Math.min(32, width)) && full(rows, Math.min(32, height)) && total >= 2 && total <= maxCells
  const safe = useMemo(
    () => readSheet({ ...sheet, clips: clips.map((c) => ({ ...c, name: c.name.trim() })) }, width, height),
    [sheet, width, height],
  )
  const bad = clips.find(
    (c) =>
      !validClipName(c.name.trim()) ||
      clips.some((d) => d !== c && d.name.trim().toLowerCase() === c.name.trim().toLowerCase()) ||
      !full(c.from, total) ||
      !full(c.to, total) ||
      c.to < c.from ||
      !full(c.fps, 60),
  )
  const allowed =
    validGrid && full(clip.from, total) && full(clip.to, total) && clip.from <= clip.to && full(clip.fps, 60)
  const frame = allowed ? Math.max(clip.from, Math.min(clip.to, now)) : 1
  const saved = !!art.sheet && JSON.stringify(art.sheet) === JSON.stringify(safe)
  const [touched, mark] = useState(false)
  const adjust = (s: SpriteSheet, i = idx, selectRange?: number) => {
    set(s)
    mark(true)
    select(i)
    pick(selectRange)
    seek(s.clips[i].from)
    ask(false)
  }
  const revise = (changes: Partial<SpriteClip>, first?: number) =>
    adjust({ ...sheet, clips: clips.map((c, i) => (i === idx ? { ...c, ...changes } : c)) }, idx, first)
  const dimension = (key: 'columns' | 'rows', value: number) => {
    const next = { ...sheet, [key]: value }
    const size = next.columns * next.rows
    if (full(size, maxCells) && validGrid && clips.length === 1 && clip.from === 1 && clip.to === total)
      next.clips = [{ ...clip, to: size }]
    adjust(next)
  }
  function range(n: number) {
    if (anchor === undefined) {
      start(false)
      revise({ from: n, to: n }, n)
    } else {
      revise({ from: Math.min(n, anchor), to: Math.max(n, anchor) })
      start(!matchMedia('(prefers-reduced-motion: reduce)').matches)
    }
  }
  function add() {
    let i = clips.length + 1
    while (clips.some((c) => c.name.toLowerCase() === 'clip ' + i)) i++
    adjust({ ...sheet, clips: [...clips, startClip('Clip ' + i, validGrid ? total : 1)] }, clips.length)
  }
  const dismiss = () => (touched && !saved ? ask(true) : close())
  const number = (label: string, value: number, max: number, change: (value: number) => void) => (
    <label>
      {label}
      <input
        type="number"
        value={value || ''}
        min="1"
        max={max}
        step="1"
        onChange={(e) => change(Number(e.target.value))}
      />
    </label>
  )
  return (
    <Modal wide title={'Animate ' + art.key} close={dismiss}>
      <div className="sa-edit">
        <div className="sa-intro">
          <strong>{art.title}</strong>
          <small>{picture ? width + ' × ' + height + ' px · Sprite sheet' : 'Reading image…'}</small>
        </div>
        {error && <p role="alert">The image could not be opened.</p>}
        {picture && (
          <>
            <div className="sa-workbench">
              <section className="sa-sheet">
                <div className="sa-count">
                  {number('Columns', columns, 32, (v) => dimension('columns', v))}
                  {number('Rows', rows, 32, (v) => dimension('rows', v))}
                  <small>{validGrid ? total + ' frames' : '2–256 frames'}</small>
                </div>
                {validGrid ? (
                  <>
                    <div className="sa-scroll sa-board">
                      <div
                        className="sa-grid"
                        style={{
                          gridTemplateColumns: 'repeat(' + columns + ',1fr)',
                          width: Math.min(370, (220 * width) / height),
                          minWidth: columns * 30,
                          minHeight: rows * 28,
                          maxHeight: Math.max(240, rows * 46),
                          gridTemplateRows: 'repeat(' + rows + ',1fr)',
                          aspectRatio: width + '/' + height,
                        }}
                      >
                        <img alt="" src={art.image} />
                        {Array.from({ length: total }, (_, n) => n + 1).map((n) => (
                          <button
                            type="button"
                            key={n}
                            className="sa-frame"
                            onClick={() => range(n)}
                            aria-label={'Choose frame ' + n}
                            title={'Frame ' + n}
                            aria-pressed={n >= clip.from && n <= clip.to}
                            data-now={frame === n}
                          >
                            {columns <= 10 && rows <= 8 && <span>{n}</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                    <small>
                      {anchor
                        ? 'Choose the last frame, or keep one still.'
                        : 'Select the first and last frame of a clip.'}{' '}
                      Frames run across each row.
                    </small>
                  </>
                ) : (
                  <p role="alert">
                    Use 1–32 rows and columns, with 2–256 frames in total. A frame needs at least one pixel in each
                    direction.
                  </p>
                )}
              </section>
              {allowed ? (
                <Monitor
                  image={picture}
                  sheet={sheet}
                  clip={clip}
                  frame={frame}
                  playing={playing}
                  start={start}
                  seek={seek}
                />
              ) : (
                <div className="sa-player sa-empty">Choose a valid range to preview a clip.</div>
              )}
            </div>
            <div className="sa-clips">
              {clips.map((c, i) => (
                <button
                  key={i}
                  className="ml-btn"
                  aria-pressed={i === idx}
                  onClick={() => {
                    select(i)
                    seek(c.from)
                    pick(undefined)
                  }}
                >
                  {c.name || 'Untitled'}
                  {i === 0 && <span>Default</span>}
                </button>
              ))}
              {clips.length < maxClips && (
                <button className="ml-link" onClick={add}>
                  <Plus size={16} /> New clip
                </button>
              )}
            </div>
            <div className="sa-settings">
              <label>
                Clip name
                <input value={clip.name} maxLength={32} onChange={(e) => revise({ name: e.target.value })} />
              </label>
              {number('From', clip.from, total, (n) => revise({ from: n }))}
              {number('To', clip.to, total, (n) => revise({ to: n }))}
              {number('FPS', clip.fps, 60, (n) => revise({ fps: n }))}
              <label>
                Playback
                <select
                  aria-label="Playback"
                  value={clip.mode}
                  onChange={(e) => revise({ mode: e.target.value as SpriteClip['mode'] })}
                >
                  <option value="loop">Loop</option>
                  <option value="once">Play once</option>
                  <option value="bounce">Bounce</option>
                </select>
              </label>
            </div>
            <div className="sa-tools">
              <small>
                {idx
                  ? 'Use this name in a game or 2D layer.'
                  : 'The default clip plays wherever this image is used.'}
              </small>
              {idx > 0 && (
                <button
                  className="ml-link"
                  onClick={() => adjust({ ...sheet, clips: [clip, ...clips.filter((c) => c !== clip)] }, 0)}
                >
                  Make default
                </button>
              )}
              {clips.length > 1 && (
                <Icon
                  title="Remove clip"
                  onClick={() =>
                    adjust({ ...sheet, clips: clips.filter((c) => c !== clip) }, Math.max(0, idx - 1))
                  }
                >
                  <Trash2 />
                </Icon>
              )}
            </div>
            {!safe && validGrid && (
              <p role="alert">
                Check {bad?.name.trim() || 'this clip'}. Use distinct names, frame numbers from 1 to {total} in
                order, and 1–60 frames per second.
              </p>
            )}
            {validGrid && (width % columns !== 0 || height % rows !== 0) && (
              <small>
                Some frames differ by one pixel. A grid that divides the image evenly will keep sizes consistent.
              </small>
            )}
          </>
        )}
        {confirm ? (
          <div className="ml-actions">
            <span>Discard clip changes?</span>
            <button className="ml-btn" onClick={() => ask(false)}>
              Keep editing
            </button>
            <button className="ml-btn" onClick={close}>
              Discard
            </button>
          </div>
        ) : (
          <div className="ml-actions">
            {art.sheet && (
              <button className="ml-link" onClick={() => apply()}>
                Use still image
              </button>
            )}
            <button className="ml-btn" onClick={dismiss}>
              Cancel
            </button>
            <button className="ml-btn primary" disabled={!safe || !picture} onClick={() => safe && apply(safe)}>
              Use animation
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
