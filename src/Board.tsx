import { useRef, useState, useEffect, useLayoutEffect } from 'react'
import type { PointerEvent, ReactNode } from 'react'
import {
  Image as Photo,
  Route,
  Plus,
  Minus,
  Maximize,
  Pencil,
  Palette,
  Hand,
  MousePointer2,
  StickyNote,
  MoveUpRight,
  Type,
  MoreHorizontal,
  Sparkles,
  Copy,
  Wrench,
  Trash2,
  PenLine,
  LockKeyhole,
  LockKeyholeOpen,
  Unlink,
  BookOpen,
  Clapperboard,
  ListChecks,
  Check,
  ImagePlus,
} from 'lucide-react'
import { Icon, Modal } from './ui'
import { chooseImage, note, photo, section, textures, uid, spaceFor } from './model'
import type { Card, PanelProps } from './types'
import { NoteText } from './canvas/NoteText'
import { Paths } from './canvas/CanvasPaths'
import { withoutCard } from './canvas/paths'
import './board.css'
type Point = { x: number; y: number }
type Transform = Point & { z: number }
type Tool = 'pointer' | 'hand' | 'link' | 'pen'
type Drag = {
  kind: 'move' | 'resize' | 'pan' | 'draw'
  start: Point
  frame: Transform
  card?: Card
  line: Point[]
}
const format = (v: number) => Math.round(v * 10) / 10
function centre(c: Card) {
  return { x: c.x + c.w / 2, y: c.y + c.h / 2 }
}
function line(a: Card, b: Card) {
  const A = centre(a),
    B = centre(b),
    dx = B.x - A.x,
    dy = B.y - A.y
  if (!dx && !dy) return ''
  const dist = Math.hypot(dx, dy)
  const edge = (c: Card) => Math.min((c.w * 0.5) / Math.abs(dx), (c.h * 0.5) / Math.abs(dy))
  const f = edge(a) + 7 / dist,
    t = 1 - edge(b) - 12 / dist
  if (f >= t) return ''
  const u = A.x + dx * f,
    v = A.y + dy * f,
    w = A.x + dx * t,
    h = A.y + dy * t
  if (Math.abs(dx) < Math.abs(dy))
    return 'M' + u + ' ' + v + ' Q' + ((u + w) / 2 - 15) + ' ' + (v + h) / 2 + ' ' + w + ' ' + h
  if (a.kind === 'image' && b.kind === 'image' && w - u > 150 && Math.abs(dy) < 150) {
    const start = a.x + a.w - 6,
      end = b.x - 14
    const y = Math.min(a.y, b.y + b.h * 0.3)
    return (
      'M' +
      start +
      ' ' +
      (a.y + 40) +
      ' C' +
      (start + 46) +
      ' ' +
      (y - 48) +
      ' ' +
      (end - 36) +
      ' ' +
      (y - 34) +
      ' ' +
      end +
      ' ' +
      (y + 5)
    )
  }
  return 'M' + u + ' ' + v + ' Q' + (u + w) / 2 + ' ' + (Math.min(v, h) - 42) + ' ' + w + ' ' + h
}
function EditCard({ card, save, close }: { card: Card; save: (c: Card) => void; close: () => void }) {
  const [d, set] = useState(card)
  return (
    <Modal
      title={
        card.kind === 'image'
          ? 'Image reference'
          : card.kind === 'palette'
            ? 'Color palette'
            : card.kind === 'note'
              ? 'Sticky note'
              : 'Canvas text'
      }
      close={close}
      wide={!!card.image}
    >
      <form
        className="ml-stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (d.title.trim() || d.text?.trim()) save({ ...d, title: d.title.trim() })
        }}
      >
        {card.image && (
          <img
            style={{ width: '100%', maxHeight: '45vh', objectFit: 'contain', borderRadius: 9 }}
            alt={card.title}
            src={card.image}
          />
        )}
        <label>
          Title
          <input
            value={d.title}
            maxLength={120}
            autoFocus
            onFocus={(e) => e.target.select()}
            onChange={(e) => set({ ...d, title: e.target.value })}
          />
        </label>
        {card.kind !== 'palette' && (
          <label>
            {card.kind === 'image' ? 'Direction' : 'Text'}
            <textarea rows={4} value={d.text || ''} onChange={(e) => set({ ...d, text: e.target.value })} />
          </label>
        )}
        {card.kind === 'note' && (
          <div className="row">
            {textures.map((color) => (
              <button
                key={color}
                title={color}
                type="button"
                className="ml-dot"
                style={{ background: color }}
                onClick={() => set({ ...d, color })}
              >
                {color === d.color && <Check size={16} />}
              </button>
            ))}
          </div>
        )}
        {card.colors && (
          <div className="row">
            {card.colors.map((c, i) => (
              <input
                aria-label={'Swatch ' + (i + 1)}
                type="color"
                key={i}
                value={c}
                onChange={(e) => set({ ...d, colors: d.colors!.map((v, j) => (j === i ? e.target.value : v)) })}
              />
            ))}
          </div>
        )}
        <div className="ml-actions">
          <button type="button" className="ml-btn" onClick={close}>
            Cancel
          </button>
          <button className="ml-btn primary" disabled={!d.title.trim() && !d.text?.trim()}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}
type Props = PanelProps & {
  selected: string
  select: (id: string) => void
  openIdea: (card: Card) => void
  pending: boolean
  prepare: (request: string) => void
}
export default function Board({
  project: p,
  update,
  ask,
  selected,
  select,
  navigate,
  jump,
  openIdea,
  pending,
  prepare,
}: Props) {
  const [reading, read] = useState<Card>()
  const [paths, openPaths] = useState(false)
  const root = useRef<HTMLDivElement>(null),
    upload = useRef<HTMLInputElement>(null),
    drag = useRef<Drag | null>(null)
  const [frame, move] = useState<Transform>({ x: 0, y: 0, z: 1 }),
    [tool, setTool] = useState<Tool>('pointer')
  const [edit, change] = useState<Card>(),
    [menu, showMenu] = useState(''),
    [temp, stage] = useState<Card>(),
    [ink, draw] = useState<Point[]>([]),
    [source, startLink] = useState('')
  const [color, penColor] = useState('#313031')
  const [compact, setCompact] = useState(false)
  // Reflow the untouched sample for portrait phones. Edits commit this layout.
  const portrait =
    compact &&
    p.id === 'windward' &&
    p.cards.length === 5 &&
    p.cards[0].x === 12 &&
    p.cards[0].w === 506 &&
    p.cards[3].x === 15 &&
    p.cards[4].x === 342
  const positions = [
    [0, 0, 606, 385],
    [6, 441, 250, 222],
    [285, 471, 324, 257],
    [4, 719, 270, 211],
    [322, 784, 255, 140],
  ]
  const layout = portrait
    ? p.cards.map((c, i) => ({
        ...c,
        x: positions[i][0],
        y: positions[i][1],
        w: positions[i][2],
        h: positions[i][3],
      }))
    : p.cards
  const cards = layout.map((c) => (temp?.id === c.id ? temp : c))
  const current = cards.find((c) => c.id === selected),
    idList = p.cards.map((x) => x.id).join(',')
  const panKey = useRef(false)
  const local = (x: number, y: number, f = frame) => {
    const box = root.current!.getBoundingClientRect()
    return { x: (x - box.x - f.x) / f.z, y: (y - box.y - f.y) / f.z }
  }
  function fit(all = layout) {
    if (!root.current) return
    const { clientWidth: W, clientHeight: H } = root.current
    const bounds = all.length ? all : [{ x: 0, y: 0, w: 850, h: 600 }]
    const x = Math.min(...bounds.map((c) => c.x)),
      y = Math.min(...bounds.map((c) => c.y))
    const w = Math.max(...bounds.map((c) => c.x + c.w)) - x,
      h = Math.max(...bounds.map((c) => c.y + c.h)) - y
    const z = Math.max(
      0.04,
      Math.min(1.36, (W - (W < 550 ? 36 : 72)) / (w + 12), (H - (W < 750 ? 158 : 137)) / (h + 10)),
    )
    move({ x: (W - w * z) / 2 - x * z, y: (H - h * z - (W < 750 ? 15 : 67)) / 2 - y * z, z: Math.max(0.04, z) })
  }
  const zoom = (val: number, x = root.current!.clientWidth / 2, y = root.current!.clientHeight / 2) =>
    move((f) => {
      const z = Math.min(4, Math.max(0.06, f.z * val))
      return { x: x - ((x - f.x) * z) / f.z, y: y - ((y - f.y) * z) / f.z, z }
    })
  const latest = useRef(layout)
  latest.current = layout
  useLayoutEffect(() => {
    fit()
  }, [idList, portrait])
  useLayoutEffect(() => {
    const el = root.current!
    const ro = new ResizeObserver(() => {
      setCompact(el.clientWidth < 550 && el.clientHeight > el.clientWidth * 1.3)
      fit(latest.current)
    })
    ro.observe(el)
    const wheel = (e: WheelEvent) => {
      if (document.querySelector('dialog[open], .work[inert]')) return
      e.preventDefault()
      const b = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey || (Math.abs(e.deltaY) > 45 && !e.deltaX))
        zoom(Math.exp(-e.deltaY * 0.002), e.clientX - b.x, e.clientY - b.y)
      else move((f) => ({ ...f, x: f.x - e.deltaX, y: f.y - e.deltaY }))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      ro.disconnect()
      el.removeEventListener('wheel', wheel)
    }
  }, [])
  useEffect(() => {
    if (!jump) return
    const frame = requestAnimationFrame(() => {
      const target = latest.current.find((c) => c.id === jump.id)
      if (target) fit([target])
    })
    return () => cancelAnimationFrame(frame)
  }, [jump, portrait])
  function choose(v: Tool) {
    setTool(v)
    showMenu('')
    startLink('')
    select('')
  }
  function commit(c: Card) {
    const found = p.cards.find((d) => d.id === c.id)
    update(
      { cards: found ? layout.map((a) => (a.id === c.id ? c : a)) : [...layout, c] },
      (found ? 'Updated ' : 'Added ') + (c.title || 'drawing'),
    )
    change(undefined)
    select(c.id)
    showMenu('')
  }
  function add(c: Card, edit = true) {
    const next = { ...c, ...spaceFor(layout, c.w, c.h) }
    choose('pointer')
    if (edit) change(next)
    else commit(next)
  }
  function uploadFile(file?: File) {
    chooseImage(file, (image) => add(photo(file!.name.replace(/\.[^.]+$/, ''), image), false))
  }
  function remove(c: Card) {
    if (c.locked) return
    if (
      p.links.some((l) => l.requires === c.id && l.from !== c.id && l.to !== c.id) &&
      !window.confirm('Removing this scene also clears the choices that require a visit to it. Remove it?')
    )
      return
    update(withoutCard({ ...p, cards: layout }, c.id), 'Deleted ' + (c.title || 'drawing'))
    choose('pointer')
  }
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement).closest('input,textarea,select,[contenteditable=true],dialog') ||
        document.querySelector('dialog[open], .work[inert]')
      )
        return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape' || e.key === 'v') choose('pointer')
      if (e.key === ' ') panKey.current = true
      if (e.key === 'h') choose('hand')
      if (e.key === '0') fit()
      if (e.key === 'n') add(note('New idea', ''))
      if (e.key === 'd') choose('pen')
      if (e.key === '=' || e.key === '+') zoom(1.15)
      if (e.key === '-') zoom(1 / 1.15)
      if ((e.key === 'Delete' || e.key === 'Backspace') && current) remove(current)
    }
    const up = () => {
      panKey.current = false
    }
    const paste = (e: ClipboardEvent) => {
      if (
        (e.target as HTMLElement).closest('textarea,input,[contenteditable=true]') ||
        document.querySelector('dialog[open], .work[inert]')
      )
        return
      const file = e.clipboardData?.files[0]
      if (file?.type.startsWith('image')) uploadFile(file)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('paste', paste)
    }
  })
  function begin(e: PointerEvent, c?: Card, resize = false) {
    if (e.button === 2) return
    e.stopPropagation()
    showMenu('')
    const hand = panKey.current || tool === 'hand' || e.button === 1
    if (tool === 'link' && c && !hand) {
      if (source && source !== c.id) {
        const existing = p.links.find((l) => l.from === source && l.to === c.id)
        update(
          {
            links: existing
              ? p.links.filter((l) => l !== existing)
              : [...p.links, { id: uid(), from: source, to: c.id }],
          },
          existing ? 'Removed connector' : 'Connected canvas items',
        )
        choose('pointer')
      } else {
        startLink(c.id)
        select(c.id)
      }
      return
    }
    const start = { x: e.clientX, y: e.clientY }
    if (tool !== 'pen' && !hand) select(c?.id || '')
    if (!hand && tool === 'pointer' && c?.locked) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = {
      kind: hand ? 'pan' : tool === 'pen' ? 'draw' : !c ? 'pan' : resize ? 'resize' : 'move',
      frame,
      start,
      card: c,
      line: [local(start.x, start.y)],
    }
  }
  function onMove(e: PointerEvent) {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.start.x,
      dy = e.clientY - d.start.y
    const z = d.frame.z,
      c = d.card
    if (d.kind === 'pan') {
      move({ ...d.frame, x: d.frame.x + dx, y: d.frame.y + dy })
      return
    }
    if (d.kind === 'draw') {
      d.line.push(local(e.clientX, e.clientY))
      draw([...d.line])
      return
    }
    if (!c || Math.abs(dx) + Math.abs(dy) < 3) return
    stage(
      d.kind === 'move'
        ? { ...c, x: format(c.x + dx / z), y: format(c.y + dy / z) }
        : { ...c, w: Math.max(110, c.w + dx / z), h: Math.max(85, c.h + dy / z) },
    )
  }
  function end() {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (temp) {
      commit(temp)
      stage(undefined)
    }
    if (d.kind === 'draw' && d.line.length > 2) {
      const pts = d.line,
        x = Math.min(...pts.map((v) => v.x)) - 4,
        y = Math.min(...pts.map((v) => v.y)) - 4
      const w = Math.max(...pts.map((v) => v.x)) - x + 4,
        h = Math.max(...pts.map((v) => v.y)) - y + 4
      const text = pts.map((q) => format(((q.x - x) / w) * 1000) + ',' + format(((q.y - y) / h) * 1000)).join(' ')
      const drawing: Card = { x, y, w, h, text, color, id: uid(), title: '', kind: 'drawing' }
      update({ cards: [...layout, drawing] }, 'Drew on the canvas')
    }
    draw([])
  }
  function toolBtn(t: Tool, label: string, icon: ReactNode) {
    return (
      <Icon title={label} className={tool === t ? 'active' : ''} onClick={() => choose(t)}>
        {icon}
      </Icon>
    )
  }
  const mc = cards.find((c) => c.id === menu)
  const selectedCard = cards.find((c) => c.id === selected)
  function actions(c: Card) {
    const inside = Math.min(root.current!.clientWidth - 204, Math.max(12, frame.x + frame.z * (c.x + c.w) - 168))
    const below = Math.max(8, Math.min(root.current!.clientHeight - 364, frame.y + frame.z * (c.y + 35)))
    return (
      <div
        className="ml-list ml-pop card-menu"
        style={{
          top: below,
          left: Math.max(6, inside),
          maxHeight: Math.max(60, root.current!.clientHeight - below - 8),
          overflowY: 'auto',
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {!c.locked && c.kind !== 'drawing' && (
          <button
            onClick={() => {
              change(c)
              showMenu('')
            }}
          >
            <PenLine />
            Edit / inspect
          </button>
        )}
        <button
          onClick={() => {
            select(c.id)
            ask('Explore this ' + (c.title || 'sketch') + ' idea for ' + p.name + '. ', c.image)
            showMenu('')
          }}
        >
          <Sparkles />
          Ask Codex
        </button>
        <button
          onClick={() => {
            update(
              {
                sections: [
                  ...p.sections,
                  section(
                    c.title || 'Concept',
                    c.text || c.colors?.join(' · ') || 'Visual reference on the idea canvas.',
                  ),
                ],
              },
              'Added canvas idea to design doc',
            )
            navigate('doc')
          }}
        >
          <BookOpen />
          Add to design doc
        </button>
        <button onClick={() => navigate('doc', undefined, 'production/new/card/' + c.id)}>
          <ListChecks />
          Plan a task
        </button>
        <button
          onClick={() => {
            update(
              {
                beats: [
                  ...p.beats,
                  { id: uid(), title: c.title || 'New beat', notes: c.text || '', image: c.image || '' },
                ],
              },
              'Storyboarded ' + c.title,
            )
            navigate('storyboard')
          }}
        >
          <Clapperboard />
          Add to storyboard
        </button>
        <button onClick={() => add({ ...c, id: uid(), title: c.title + ' copy', locked: false }, false)}>
          <Copy />
          Duplicate
        </button>
        <button onClick={() => commit({ ...c, locked: !c.locked })}>
          {c.locked ? <LockKeyholeOpen /> : <LockKeyhole />}
          {c.locked ? 'Unlock' : 'Lock'}
        </button>
        {p.links.some((l) => [l.from, l.to].includes(c.id)) && (
          <button
            onClick={() => {
              update({ links: p.links.filter((l) => l.from !== c.id && l.to !== c.id) }, 'Removed connectors')
              showMenu('')
            }}
          >
            <Unlink />
            Disconnect
          </button>
        )}
        {!c.locked && (
          <button className="danger" onClick={() => remove(c)}>
            <Trash2 />
            Delete
          </button>
        )}
      </div>
    )
  }
  return (
    <div
      ref={root}
      className={'board ' + tool}
      style={{
        backgroundColor: p.board,
        backgroundSize: Math.max(12, 22 * frame.z) + 'px ' + Math.max(12, 22 * frame.z) + 'px',
        backgroundPosition: frame.x + 'px ' + frame.y + 'px',
      }}
      onPointerDown={(e) => begin(e)}
      onPointerMove={onMove}
      onPointerUp={end}
      onPointerCancel={end}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        uploadFile(e.dataTransfer.files[0])
      }}
    >
      <div
        className="map-layer"
        style={{ transform: 'translate(' + frame.x + 'px,' + frame.y + 'px) scale(' + frame.z + ')' }}
      >
        <svg width="1" height="1" style={{ position: 'absolute', overflow: 'visible', pointerEvents: 'none' }}>
          <defs>
            <marker id="cap" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="7" markerHeight="7" orient="auto">
              <path
                d="M1 1L10 6L1 11"
                fill="none"
                stroke="#565652"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </marker>
          </defs>
          {p.links.map((l) => {
            const a = cards.find((c) => c.id === l.from),
              b = cards.find((c) => c.id === l.to)
            return a && b ? (
              <path
                d={line(a, b)}
                stroke="#565652"
                strokeWidth="2.5"
                fill="none"
                strokeLinecap="round"
                strokeDasharray="7 8"
                markerEnd="url(#cap)"
                key={l.id}
              />
            ) : null
          })}
          <polyline
            points={ink.map((pt) => pt.x + ',' + pt.y).join(' ')}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            stroke={color}
          />
        </svg>
        {cards.map((c) => (
          <div
            key={c.id}
            className={'board-card bc-' + c.kind + (selected === c.id ? ' chosen' : '')}
            role="group"
            data-small={c.h < 144 || c.w < 175 ? true : undefined}
            aria-label={c.title || 'Sketch'}
            style={{
              left: c.x,
              top: c.y,
              width: c.w,
              height: c.h,
              backgroundColor: c.kind === 'note' ? c.color : undefined,
              transform: 'rotate(' + (c.rotate || 0) + 'deg)',
            }}
            onPointerDown={(e) => begin(e, c)}
            onDoubleClick={() => {
              if (!c.locked && c.kind !== 'drawing' && tool === 'pointer') change(c)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              select(c.id)
              showMenu(c.id)
            }}
          >
            {c.kind === 'image' ? (
              <>
                <img draggable={false} src={c.image} alt={c.title} />
                <div className="bc-caption">
                  <Photo />
                  {c.title}
                </div>
              </>
            ) : c.kind === 'palette' ? (
              <>
                <div className="bc-caption">
                  <Palette />
                  {c.title}
                </div>
                <div className="swatches">
                  {c.colors?.map((color, i) => (
                    <span key={i} title={color} style={{ background: color }} />
                  ))}
                </div>
              </>
            ) : c.kind === 'drawing' ? (
              <svg style={{ width: '100%', height: '100%' }} viewBox="0 0 1000 1000" preserveAspectRatio="none">
                <polyline
                  points={c.text}
                  strokeWidth={3 * frame.z}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  fill="none"
                  stroke={c.color}
                />
              </svg>
            ) : (
              <>
                <strong>{c.title}</strong>
                <NoteText card={c} read={() => read(c)} />
                {c.toolIdea && (
                  <button
                    className="bc-open-idea"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => openIdea(c)}
                  >
                    <Wrench />
                    {c.toolIdea.system ? 'Open tool brief' : 'Open game brief'}
                  </button>
                )}
                {p.id === 'windward' && c.title === 'Core loop' && (
                  <svg
                    className="mail-doodle"
                    viewBox="0 0 75 35"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M32 8L66 5L68 26L34 29ZM32 8L50 19L66 5M26 13L12 15M27 19L4 22M27 25L17 26" />
                  </svg>
                )}
              </>
            )}
            <button
              className="bc-more"
              title={'Options for ' + (c.title || 'sketch')}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                showMenu(menu === c.id ? '' : c.id)
                select(c.id)
              }}
            >
              {c.locked ? <LockKeyhole /> : <MoreHorizontal />}
            </button>
            {selected === c.id && !c.locked && (
              <div className="bc-handle" onPointerDown={(e) => begin(e, c, true)} />
            )}
          </div>
        ))}
      </div>
      <button
        className="ml-btn cp-open"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => {
          showMenu('')
          openPaths(true)
        }}
      >
        <Route />
        Canvas paths
      </button>
      {paths && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onDrop={(e) => {
            e.preventDefault()
            e.stopPropagation()
          }}
        >
          <Paths
            project={p}
            update={update}
            initial={selected}
            pending={pending}
            close={() => openPaths(false)}
            prepare={prepare}
          />
        </div>
      )}
      {!p.cards.length && (
        <div className="board-empty" onPointerDown={(e) => e.stopPropagation()}>
          <h2>What are you imagining?</h2>
          <p>Start with a sketch, a thought or an image.</p>
          <div className="row">
            <button className="ml-btn" onClick={() => add(note('The idea', ''))}>
              <StickyNote />
              Add an idea
            </button>
            <button className="ml-btn" onClick={() => upload.current?.click()}>
              <ImagePlus />
              Add image
            </button>
          </div>
        </div>
      )}
      {selectedCard && !menu && tool === 'pointer' && !temp && (
        <div
          className="mini-tools"
          style={{
            top: Math.max(6, frame.y + selectedCard.y * frame.z - 51),
            left: Math.max(
              75,
              Math.min((root.current?.clientWidth ?? innerWidth) - 75, frame.x + centre(selectedCard).x * frame.z),
            ),
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {!selectedCard.locked && selectedCard.kind !== 'drawing' && (
            <Icon title="Edit item" onClick={() => change(selectedCard)}>
              <PenLine />
            </Icon>
          )}
          <Icon title="Discuss in Codex" onClick={() => ask('', selectedCard.image)}>
            <Sparkles />
          </Icon>
          <Icon title="More actions" onClick={() => showMenu(selectedCard.id)}>
            <MoreHorizontal />
          </Icon>
        </div>
      )}
      {mc && actions(mc)}
      <div className="board-zoom floating" onPointerDown={(e) => e.stopPropagation()}>
        <Icon title="Zoom out" onClick={() => zoom(0.85)}>
          <Minus />
        </Icon>
        <button title="Actual size" onClick={() => zoom(1 / frame.z)}>
          {Math.round(frame.z * 100)}%
        </button>
        <Icon title="Zoom in" onClick={() => zoom(1.18)}>
          <Plus />
        </Icon>
        <span />
        <Icon title="Fit canvas (0)" onClick={() => fit()}>
          <Maximize />
        </Icon>
      </div>
      <div className="board-tools floating" onPointerDown={(e) => e.stopPropagation()}>
        {toolBtn('pointer', 'Select (V)', <MousePointer2 fill={tool === 'pointer' ? 'currentColor' : 'none'} />)}
        {toolBtn('hand', 'Pan (H)', <Hand />)}
        <span />
        <Icon title="Add sticky note (N)" onClick={() => add(note('New idea', ''))}>
          <StickyNote />
        </Icon>
        <Icon title="Add text" onClick={() => add({ ...note('Text', ''), kind: 'text', h: 110 })}>
          <Type />
        </Icon>
        <Icon title="Add image" onClick={() => upload.current?.click()}>
          <Photo />
        </Icon>
        {toolBtn('pen', 'Draw (D)', <Pencil />)}
        {toolBtn('link', 'Connect ideas', <MoveUpRight />)}
        <span />
        <Icon
          title="Add palette"
          onClick={() =>
            add({
              id: uid(),
              kind: 'palette',
              title: 'Color palette',
              colors:
                p.concept || p.activeGameId
                  ? Array.from(
                      new Set([
                        p.accent,
                        p.board,
                        ...(p.references?.[0]?.colors || []),
                        '#fbd888',
                        '#ffffff',
                        '#284751',
                      ]),
                    ).slice(0, 5)
                  : [p.game.sky, p.game.accent, '#fbd888', '#ffffff', '#284751'],
              x: 0,
              y: 0,
              w: 218,
              h: 124,
            })
          }
        >
          <Palette />
        </Icon>
        {tool === 'pen' && (
          <div className="tool-hint">
            <label>
              Draw <input type="color" value={color} onChange={(e) => penColor(e.target.value)} />
            </label>{' '}
            <button onClick={() => choose('pointer')}>Done</button>
          </div>
        )}
        {tool === 'link' && (
          <div className="tool-hint">{source ? 'Choose a second item' : 'Select two items to connect'}</div>
        )}
      </div>
      <input
        type="file"
        accept="image/*"
        hidden
        ref={upload}
        onChange={(e) => {
          uploadFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {reading && (
        <div onPointerDown={(e) => e.stopPropagation()}>
          <Modal title={reading.title || 'Untitled note'} close={() => read(undefined)}>
            <div className="bc-reader">{reading.text}</div>
            <div className="ml-actions">
              {!reading.locked && (
                <button
                  className="ml-btn"
                  onClick={() => {
                    change(reading)
                    read(undefined)
                  }}
                >
                  <Pencil />
                  Edit note
                </button>
              )}
              <button className="ml-btn primary" onClick={() => read(undefined)}>
                Done
              </button>
            </div>
          </Modal>
        </div>
      )}
      {edit && (
        <div onPointerDown={(e) => e.stopPropagation()}>
          <EditCard card={edit} save={commit} close={() => change(undefined)} />
        </div>
      )}
    </div>
  )
}
