import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Gamepad2, ImagePlus, Play, RotateCcw, Upload } from 'lucide-react'
import { Modal } from '../ui'
import { asset } from '../assets'
import { FocusPicker } from '../art/FocusPicker'
import { studioPoster } from '../art/scenes'
import { gallery } from '../art/gallery'
import {
  defaultLook,
  playerLook,
  posterPage,
  posterPattern,
  saveLook,
  type PlayerLook,
} from '../engine/presentation'
import { currentGame, fileData } from '../model'
import type { PanelProps } from '../types'
import { playableHTML } from './History'
import './player.css'

// A poster can be several megabytes. Comparing primitive fields avoids
// serializing two copies of that image for every keystroke.
function sameLook(a: PlayerLook, b: PlayerLook) {
  return (Object.keys({ ...a, ...b }) as (keyof PlayerLook)[]).every((key) =>
    key === 'focus' ? a.focus?.x === b.focus?.x && a.focus?.y === b.focus?.y : a[key] === b[key],
  )
}

type Props = Pick<PanelProps, 'project' | 'update'> & { back: () => void }
export function PlayerSetup({ project, update, back }: Props) {
  const game = currentGame(project)
  const title = game?.title || project.game.title || project.name
  const preset = playerLook(project)
  const defaults = defaultLook(project)
  const [draft, edit] = useState(preset || defaults)
  const [html, setPage] = useState('')
  const [view, size] = useState<'Fit' | 'Phone' | 'Landscape'>('Fit')
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  const [discard, confirm] = useState(false)
  const [picking, pick] = useState(false)
  const [query, search] = useState('')
  const upload = useRef<HTMLInputElement>(null)
  const images = useMemo(() => gallery(project), [project])
  const options = images.filter((item) =>
    (item.title + ' ' + item.from).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const changed = !sameLook(draft, preset || defaults)
  const visible = useDeferredValue(draft)
  const poster = useMemo(() => (visible.launch ? posterPage(title, visible) : ''), [visible, title])
  const touch = game || project.game.kind !== 'puzzle'
  function set(patch: Partial<PlayerLook>) {
    edit((old) => ({ ...old, ...patch }))
    report('')
  }
  function leave() {
    if (html) return setPage('')
    if (picking) return pick(false)
    if (changed && !discard) return confirm(true)
    back()
  }
  async function preview() {
    report('')
    wait(true)
    try {
      setPage(await playableHTML({ ...project, players: saveLook(project, draft) }))
    } catch (e) {
      report((e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function choose(image: string | File) {
    wait(true)
    report('')
    try {
      let data: string
      if (typeof image === 'string') {
        const src = asset(image)
        if (posterPattern.test(src) && src.length <= 10_000_000) data = src
        else {
          if (!/^\/art\/[\w-]+\.(?:webp|png|jpe?g)$/i.test(src) && !posterPattern.test(src))
            throw Error('Choose a project image or upload artwork.')
          const response = await fetch(src, { redirect: 'error' })
          if (!response.ok) throw Error('That picture was unavailable. Try uploading a copy.')
          data = await fileData(await response.blob())
        }
      } else {
        if (!/^image\/(png|webp|jpeg)$/.test(image.type) || image.size > 20_000_000)
          throw Error('Choose a PNG, JPEG or WebP file up to 20 MB.')
        data = await fileData(image)
      }
      if (data.length > 10_000_000 || !posterPattern.test(data)) throw Error('Choose a smaller picture.')
      const bitmap = new Image()
      bitmap.src = data
      await bitmap.decode()
      set({ poster: data, focus: image === project.cover ? project.coverFocus : undefined })
      pick(false)
    } catch {
      report('Could not load the picture. Choose a readable PNG, JPEG or WebP file up to 20 MB.')
    } finally {
      wait(false)
    }
  }
  function chooseStudio() {
    if (project.cover && project.theme !== 'scene') return void choose(project.cover)
    try {
      set({ poster: studioPoster(project.name, project.backdrop, project.accent), focus: undefined })
    } catch {
      report('Could not prepare studio artwork. Try a different picture.')
    }
  }
  const problem = error && <p role="alert">{error}</p>
  if (discard)
    return (
      <Modal title="Discard player changes?" close={() => confirm(false)}>
        <div className="ml-stack">
          <p>The saved game and player will stay as they were.</p>
          <div className="ml-actions">
            <button className="ml-btn" onClick={back}>
              Discard changes
            </button>
            <button className="ml-btn primary" onClick={() => confirm(false)}>
              Keep editing
            </button>
          </div>
        </div>
      </Modal>
    )
  if (picking)
    return (
      <Modal title="Choose title artwork" wide close={leave}>
        <div className="ml-stack">
          <p>This picture will be included with the exported game.</p>
          <input
            type="search"
            aria-label="Find title artwork"
            placeholder="Search project images"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {problem}
          <div className="ps-gallery">
            {options.map((item, i) => (
              <button type="button" key={i} disabled={busy} onClick={() => choose(item.image)}>
                <img loading="lazy" src={asset(item.image)} alt="" />
                {item.title}
              </button>
            ))}
          </div>
          {!options.length && <small>No matching pictures.</small>}
          <button className="ml-btn" onClick={leave}>
            <ArrowLeft />
            Back to player setup
          </button>
        </div>
      </Modal>
    )
  if (html)
    return (
      <Modal wide title="Test exported game" close={leave}>
        <div className="ps-test">
          <div className="ps-stage" data-view={view}>
            <iframe title="Exported game" sandbox="allow-scripts" allowFullScreen srcDoc={html} />
          </div>
          <div className="ps-row">
            <button type="button" className="ml-btn" onClick={leave}>
              <ArrowLeft />
              Back to player setup
            </button>
            <div className="ps-sizes" role="group" aria-label="Preview size">
              {(['Fit', 'Phone', 'Landscape'] as const).map((mode) => (
                <button
                  type="button"
                  className="ml-btn"
                  key={mode}
                  aria-pressed={view === mode}
                  onClick={() => size(mode)}
                >
                  {mode}
                </button>
              ))}
            </div>
            <small>{(new Blob([html]).size / 1048576).toFixed(1)} MiB · Offline HTML</small>
          </div>
        </div>
      </Modal>
    )
  return (
    <Modal title="Player setup" wide close={leave}>
      <div className="ps-root">
        <div className="ps-left">
          {poster ? (
            <div className="ps-cover">
              <iframe title="Start screen preview" sandbox="" tabIndex={-1} srcDoc={poster} />
              <button type="button" aria-label="Test this start screen" disabled={busy} onClick={preview} />
            </div>
          ) : (
            <div className="ps-plain">
              <Gamepad2 size={35} />
              <strong>{title}</strong>
              <span>Starts directly in the game</span>
            </div>
          )}
          <div className="ps-row">
            <button type="button" className="ml-btn" disabled={busy} onClick={preview}>
              <Play />
              {busy ? 'Preparing…' : 'Test player'}
            </button>
            <small>Uses your saved game</small>
          </div>
          <div className="ps-checks">
            <label>
              <input type="checkbox" checked={draft.score} onChange={(e) => set({ score: e.target.checked })} />
              Show the player’s score display
            </label>
            {!!game?.controls.length && (
              <label>
                <input
                  type="checkbox"
                  checked={draft.settings}
                  onChange={(e) => set({ settings: e.target.checked })}
                />
                Let players change game settings
              </label>
            )}
          </div>
          {touch && (
            <div className="ps-touch">
              <label>
                Touch buttons
                <select
                  value={draft.buttons}
                  onChange={(e) => set({ buttons: e.target.value as PlayerLook['buttons'] })}
                >
                  <option value="auto">Automatic</option>
                  <option value="on">Always show</option>
                  <option value="off">Hide</option>
                </select>
              </label>
              {draft.buttons !== 'off' && (
                <label>
                  Space button label
                  <input
                    type="text"
                    placeholder={game ? 'Space' : project.game.kind === 'platformer' ? 'Jump' : 'Boost'}
                    maxLength={18}
                    value={draft.action}
                    onChange={(e) => set({ action: e.target.value })}
                  />
                </label>
              )}
            </div>
          )}
          <small>
            These choices affect the exported player. The game’s own score and controls still work as designed.
          </small>
        </div>
        <div className="ps-options">
          <label className="ps-toggle">
            <input type="checkbox" checked={draft.launch} onChange={(e) => set({ launch: e.target.checked })} />
            Show a start screen
          </label>
          {draft.launch ? (
            <>
              <label>
                Creator credit
                <input
                  type="text"
                  maxLength={80}
                  value={draft.credit}
                  placeholder="Optional name or studio"
                  onChange={(e) => set({ credit: e.target.value })}
                />
              </label>
              <label>
                How to play
                <textarea
                  rows={4}
                  maxLength={480}
                  placeholder="Give the player a goal and explain the controls."
                  value={draft.instructions}
                  onChange={(e) => set({ instructions: e.target.value })}
                />
              </label>
              <div className="ps-picker">
                <b>Title artwork</b>
                <input
                  ref={upload}
                  hidden
                  type="file"
                  accept="image/jpeg,image/webp,image/png"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void choose(file)
                  }}
                />
                <div className="ps-row">
                  <button
                    type="button"
                    className="ml-btn"
                    disabled={!images.length || busy}
                    onClick={() => {
                      search('')
                      pick(true)
                    }}
                  >
                    <ImagePlus />
                    Project images
                  </button>
                  <button type="button" className="ml-btn" disabled={busy} onClick={() => upload.current?.click()}>
                    <Upload />
                    Upload
                  </button>
                  <button type="button" className="ml-btn" disabled={busy} onClick={chooseStudio}>
                    Use studio art
                  </button>
                  {draft.poster && (
                    <button
                      type="button"
                      className="ml-link"
                      onClick={() => set({ poster: undefined, focus: undefined })}
                    >
                      Remove picture
                    </button>
                  )}
                </div>
                {draft.poster && (
                  <FocusPicker picture={draft.poster} point={draft.focus} change={(focus) => set({ focus })} />
                )}
                <small>Your credit, instructions and a copy of the chosen artwork will be in the game file.</small>
              </div>
            </>
          ) : (
            <p>Add a title, artwork, credit and instructions before play begins.</p>
          )}
          <label className="ps-color">
            Player accent
            <input type="color" value={draft.accent} onChange={(e) => set({ accent: e.target.value })} />
          </label>
          {problem}
        </div>
        <div className="ps-actions">
          <button type="button" className="ml-link row" onClick={() => edit(defaults)}>
            <RotateCcw size={14} />
            Use defaults
          </button>
          <button className="ml-btn" type="button" onClick={leave}>
            Back to export
          </button>
          <button
            className="ml-btn primary"
            type="button"
            disabled={!changed || busy}
            onClick={() => {
              const look = sameLook(draft, defaults) ? undefined : draft
              update(
                { players: saveLook(project, look) },
                'Updated the player for ' + title,
                'Before player setup',
              )
              back()
            }}
          >
            Save player
          </button>
        </div>
      </div>
    </Modal>
  )
}
