import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  Download,
  Gamepad2,
  LoaderCircle,
  Pencil,
  RotateCcw,
  Shapes,
  Trash2,
} from 'lucide-react'
import { generateCartridge, type AIStatus } from './ai'
import { cartridgeHTML, demoCartridge, type Cartridge } from './engine/cartridge'
import type { PanelProps, Project } from './types'
import { download, photo, spaceFor, uid } from './model'
import { CodexLogo, Icon, Modal } from './ui'
import { Gallery } from './custom/Gallery'
import Stage from './custom/Stage'
import { loom } from './custom/loom'
import './custom/custom.css'

type Build = Cartridge & { kind: 'game' | 'tool' }
type Props = PanelProps & {
  status: AIStatus
  connect: () => void
  initial?: string
  initialPrompt?: string
  onSelect: (id: string) => void
}

function context(project: Project) {
  return JSON.stringify({
    game: project.name,
    premise: project.description.slice(0, 2000),
    direction: project.artNotes?.slice(0, 1200),
    world: project.game,
    references: project.cards
      .slice(0, 16)
      .map(({ title, text, colors }) => ({ title, text: text?.slice(0, 350), colors })),
    design: project.sections
      .slice(0, 10)
      .map(({ title, body, status, locked }) => ({ title, body: body.slice(0, 800), status, locked })),
    storyboard: project.beats.slice(0, 6).map(({ title, notes }) => ({ title, notes: notes.slice(0, 400) })),
  }).slice(0, 20000)
}

export default function Custom(props: Props) {
  const { initial, project, onSelect } = props
  const entry = project.cartridges?.find((c) => c.id === initial)
  return (
    <div className="ct-root">
      {entry || initial === 'new-game' || initial === 'new-tool' ? (
        <Editor key={project.id + '/' + initial} {...props} saved={entry} />
      ) : (
        <Gallery project={project} open={onSelect} />
      )}
    </div>
  )
}

function Editor({
  project,
  update,
  ask,
  navigate,
  initial,
  initialPrompt,
  onSelect,
  status,
  connect,
  saved,
}: Props & { saved?: Build }) {
  const kind = saved?.kind ?? (initial === 'new-game' ? 'game' : 'tool')
  const game = kind === 'game'
  const demo = game ? demoCartridge : loom
  const [draft, setDraft] = useState<Build>()
  const [text, write] = useState(saved ? '' : initialPrompt || '')
  const [request, setRequest] = useState('')
  const [pending, wait] = useState(false)
  const [changes, adjust] = useState<Record<string, number>>({})
  const [notice, notify] = useState('')
  const [error, report] = useState('')
  const [promptError, fail] = useState('')
  const [exporting, exportBusy] = useState(false)
  const [modal, open] = useState<'delete' | 'rename' | 'leave' | null>(null)
  const abort = useRef<AbortController | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const builds = project.cartridges || []
  const source = draft || saved
  const active = useMemo(
    () =>
      source && {
        ...source,
        controls: source.controls.map((c) => ({ ...c, value: changes[c.key] ?? c.value })),
      },
    [source, changes],
  )
  const dirty = active?.controls.some((c, i) => c.value !== source?.controls[i].value)
  const seedPrompt = game
    ? 'Build a rhythm game where each tap sends a firefly through the next ring. Let me tune tempo, ring size and speed.'
    : 'Create an interactive particle fountain. Let me move the source with my pointer and tune gravity, spread and color.'

  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => notify(''), 3200)
    return () => clearTimeout(id)
  }, [notice])
  useEffect(() => {
    adjust({})
    report('')
  }, [saved])
  function review(next?: Build, prompt = '') {
    setDraft(next)
    setRequest(prompt)
    adjust({})
    report('')
    fail('')
    panel.current?.closest('.ct-root')?.scrollTo({ top: 0 })
  }
  function save(item: Build, label: string) {
    const next = saved ? builds.map((c) => (c.id === saved.id ? { ...item, id: saved.id } : c)) : [...builds, item]
    update({ cartridges: next }, label + ' ' + item.title)
    review()
    notify('Saved in ' + project.name)
    if (!saved) onSelect(item.id)
  }
  function duplicate() {
    if (!active) return
    const next = { ...active, title: active.title.slice(0, 92) + ' copy', id: uid() }
    update({ cartridges: [...builds, next] }, 'Duplicated ' + active.title)
    onSelect(next.id)
  }
  function prefill(prompt: string) {
    write(prompt)
    fail('')
    input.current?.focus()
    input.current?.scrollIntoView({ block: 'nearest' })
  }

  async function send() {
    const message = text.trim()
    if (!message || pending) return
    if (!status.available) {
      connect()
      return
    }
    const signal = new AbortController()
    abort.current = signal
    wait(true)
    fail('')
    try {
      const result = await generateCartridge(
        { message, kind, context: context(project), previous: active },
        signal.signal,
      )
      if (signal.signal.aborted) return
      review({ ...result, id: active?.id ?? uid(), kind }, message)
      write('')
    } catch (reason) {
      if (!signal.signal.aborted) fail(reason instanceof Error ? reason.message : 'Generation failed. Try again.')
    } finally {
      if (abort.current === signal) {
        abort.current = null
        wait(false)
      }
    }
  }
  function cancel() {
    abort.current?.abort()
    abort.current = null
    wait(false)
  }
  async function exportBuild() {
    if (!active) return
    exportBusy(true)
    report('')
    try {
      const file = active.title.trim().replace(/[^a-z0-9._-]+/gi, '-') || 'MunkyLabs'
      download(await cartridgeHTML(active), file + '.html', 'text/html;charset=utf-8')
    } catch (reason) {
      report(reason instanceof Error ? reason.message : 'Download failed. Try again.')
    } finally {
      exportBusy(false)
    }
  }
  function saveFrame(image: string, destination: 'chat' | 'storyboard' | 'canvas') {
    if (!active) return
    const settings = active.controls.map((c) => c.label + ' ' + c.value).join(', ')
    if (destination === 'chat') {
      ask(
        'Review this frame from my custom ' +
          kind +
          ' “' +
          active.title +
          '”. ' +
          active.description +
          (settings ? ' Current controls include ' + settings + '.' : '') +
          ' What should I change?',
        image,
      )
    } else if (destination === 'canvas') {
      const card = photo(active.title, image, 0, 0, 368, 244)
      update(
        { cards: [...project.cards, { ...card, ...spaceFor(project.cards, card.w, card.h) }] },
        'Captured ' + active.title + ' on the canvas',
      )
      notify('Frame added to the idea canvas')
    } else {
      const beat = {
        id: uid(),
        title: active.title,
        notes: [active.description, settings].filter(Boolean).join('\n'),
        image,
      }
      update({ beats: [...project.beats, beat] }, 'Saved ' + active.title + ' to storyboard')
      notify('Frame added to the storyboard')
    }
  }

  return (
    <div ref={panel} className={'ct-editor' + (active ? '' : ' ct-empty')}>
      <header className="ct-top">
        <button className="ml-link row" onClick={() => (draft || dirty || pending ? open('leave') : onSelect(''))}>
          <ArrowLeft />
          All builds
        </button>
        {active && (
          <div className="row">
            {saved && !draft && (
              <>
                <Icon title="Rename" disabled={pending} onClick={() => open('rename')}>
                  <Pencil />
                </Icon>
                <Icon title="Duplicate" disabled={pending} onClick={duplicate}>
                  <Copy />
                </Icon>
                <Icon title="Delete" disabled={pending} onClick={() => open('delete')}>
                  <Trash2 />
                </Icon>
              </>
            )}
            <button className="ml-btn" disabled={exporting} onClick={exportBuild}>
              <Download />
              {exporting ? 'Building…' : 'Export HTML'}
            </button>
          </div>
        )}
      </header>
      {active && source ? (
        <>
          {draft && (
            <div className="ct-review">
              <strong>{request ? 'Review Codex draft' : 'Built-in example'}</strong>
              <button
                className="ml-link"
                disabled={pending}
                onClick={() => {
                  review()
                  if (request) write(request)
                }}
              >
                Discard
              </button>
              <button
                className="ml-btn primary"
                disabled={pending}
                onClick={() => save(active, saved ? 'Updated' : 'Added')}
              >
                <Check />
                {saved ? 'Apply changes' : 'Save to project'}
              </button>
            </div>
          )}
          {request && <div className="ct-request">{request}</div>}
          <h2>{active.title}</h2>
          <p>{active.description}</p>
          {error && <p role="alert">{error}</p>}
          <div className={'ct-experiment' + (active.controls.length ? ' ct-controls' : '')}>
            <Stage source={source} tuned={active} game={game} saveFrame={saveFrame} repair={prefill} />
            {!!active.controls.length && (
              <section>
                <div className="ct-panelbar">
                  <h3>Controls</h3>
                  <Icon title="Reset controls" disabled={!dirty || pending} onClick={() => adjust({})}>
                    <RotateCcw />
                  </Icon>
                </div>
                {active.controls.map((c) => (
                  <label className="ct-slider" key={c.key}>
                    <span>
                      <b>{c.label}</b>
                      <output>{c.value}</output>
                    </span>
                    <input
                      aria-label={c.label}
                      type="range"
                      min={c.min}
                      max={c.max}
                      value={c.value}
                      step={c.step}
                      disabled={pending}
                      style={{
                        background:
                          'linear-gradient(to right,var(--accent) ' +
                          (100 * (c.value - c.min)) / (c.max - c.min) +
                          '%,var(--line) 0)',
                      }}
                      onChange={(e) => adjust({ ...changes, [c.key]: e.target.valueAsNumber })}
                    />
                  </label>
                ))}
                {dirty &&
                  (draft ? (
                    <small>Saving this draft will include your settings.</small>
                  ) : (
                    <button className="ml-btn" disabled={pending} onClick={() => save(active, 'Tuned')}>
                      <Check />
                      Save settings
                    </button>
                  ))}
              </section>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="ct-sign">{game ? <Gamepad2 /> : <Shapes />}</div>
          <h2>{game ? 'What do you want to play?' : 'What would you like to design?'}</h2>
          <p>
            {game
              ? 'Describe a 2D game, the controls and the goal.'
              : 'Describe a visual tool, its inputs and the result you want to see.'}{' '}
            Codex will use {project.name} as a starting point.
          </p>
        </>
      )}

      <form
        className="ct-prompt"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <label htmlFor="custom-brief">
          <CodexLogo />
          {active ? 'Refine with Codex' : 'Build with Codex'}
        </label>
        <textarea
          ref={input}
          id="custom-brief"
          rows={active ? 2 : 4}
          maxLength={6000}
          value={text}
          disabled={pending}
          onChange={(e) => {
            fail('')
            write(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              void send()
            }
          }}
          placeholder={active ? 'Describe a change or ask for a new control…' : seedPrompt}
        />
        {promptError && <p role="alert">{promptError}</p>}
        <div className="ct-panelbar">
          {pending ? (
            <>
              <span role="status" className="row">
                <LoaderCircle className="ct-spin" />
                Building your {kind}…
              </span>
              <button type="button" className="ml-btn" onClick={cancel}>
                Cancel
              </button>
            </>
          ) : (
            <>
              {active ? (
                <small>Review the draft before saving.</small>
              ) : (
                <button type="button" className="ml-link" onClick={() => prefill(seedPrompt)}>
                  Use example prompt
                </button>
              )}
              {status.available ? (
                <button className="ml-btn primary" type="submit" disabled={!text.trim()}>
                  {promptError ? 'Retry' : active ? 'Revise' : 'Generate'}
                  <ArrowUp />
                </button>
              ) : (
                <button className="ml-btn" type="button" onClick={connect}>
                  Connect Codex
                </button>
              )}
            </>
          )}
        </div>
      </form>
      {!status.available && (
        <small className="ct-note">
          Custom generation needs a Codex connection. Built-in examples run locally.
        </small>
      )}
      {!active && (
        <div className="ct-demo">
          <div>
            <b>{demo.title}</b>
            <small>{demo.description}</small>
          </div>
          <button className="ml-btn" onClick={() => review({ ...demo, kind, id: uid() })} disabled={pending}>
            Try example
          </button>
        </div>
      )}
      {notice && (
        <div className="ct-notice" role="status">
          {notice}
          {notice.includes('storyboard') && !draft && !dirty && (
            <button onClick={() => navigate('storyboard')}>Open</button>
          )}
          {notice.includes('canvas') && !draft && !dirty && (
            <button onClick={() => navigate('canvas')}>Open</button>
          )}
        </div>
      )}

      {modal === 'rename' && active && (
        <Modal title="Rename build" close={() => open(null)}>
          <form
            className="ml-stack"
            onSubmit={(e) => {
              e.preventDefault()
              const title = String(new FormData(e.currentTarget).get('title')).trim()
              if (title) {
                save({ ...active, title }, 'Renamed build to')
                open(null)
              }
            }}
          >
            <label>
              Name
              <input name="title" required maxLength={100} defaultValue={active.title} autoFocus />
            </label>
            <button className="ml-btn primary">Save name</button>
          </form>
        </Modal>
      )}
      {modal && modal !== 'rename' && (
        <Modal title={modal === 'leave' ? 'Leave this build?' : 'Delete this build?'} close={() => open(null)}>
          <p>
            {modal === 'leave'
              ? 'Any unapplied changes and current generation will be discarded.'
              : 'This removes “' + active?.title + '” from ' + project.name + '.'}
          </p>
          <div className="ml-actions">
            <button className="ml-btn" onClick={() => open(null)}>
              Cancel
            </button>
            <button
              className="ml-btn primary"
              onClick={() => {
                if (modal === 'delete' && saved)
                  update({ cartridges: builds.filter((c) => c.id !== saved.id) }, 'Deleted ' + saved.title)
                onSelect('')
              }}
            >
              {modal === 'leave' ? 'Leave' : 'Delete'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
