import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  Check,
  Columns2,
  ImagePlus,
  Library,
  Maximize2,
  Palette,
  Pipette,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react'
import { generateImage, type AIStatus } from './ai'
import { chooseImage, library, photo, section, sectionName, spaceFor, uid } from './model'
import type { Card, PanelProps, Project } from './types'
import { Modal, Icon, CodexLogo } from './ui'
import { extract, pick } from './art/colors'
import { GamePaletteDialog, Swatches } from './art/GamePalette'
import MediaPanel from './custom/Media'
import { paletteText } from './art/palette'
import './art/art.css'

type Reference = NonNullable<Project['references']>[number]
type ArtProps = PanelProps & {
  status: AIStatus
  connect: () => void
  hasPreview: boolean
  prepare: (prompt: string) => void
}

function gallery(project: Project, includeSamples: boolean) {
  const images = new Map<string, Reference>()
  function add(ref: Reference) {
    if (ref.image && !images.has(ref.image)) images.set(ref.image, ref)
  }
  project.references?.forEach(add)
  for (const { id, image, title, colors } of project.cards) {
    if (image)
      add({
        id,
        image,
        title: title || 'Untitled sketch',
        colors: colors || library.find((i) => i.image === image)?.colors || [],
      })
  }
  for (const beat of project.beats)
    if (beat.image) add({ id: 'frame-' + beat.id, image: beat.image, title: beat.title, colors: [] })
  add({ id: 'cover', image: project.cover, title: 'Project cover', colors: [] })
  for (const c of project.cartridges ?? [])
    for (const a of c.assets ?? []) {
      add({ id: 'build/' + c.id + '/' + a.key, title: a.title, image: a.image, colors: [] })
    }
  if (includeSamples) library.forEach((art) => add({ ...art, id: art.image }))
  return [...images.values()]
}

function ArtPrint({
  art,
  studio,
  report,
  openPalette,
}: {
  art: Reference
  studio: PanelProps
  report: (s: string) => void
  openPalette: (samples: string[]) => void
}) {
  const { project: p, ask, update, navigate } = studio
  const [colors, setColors] = useState(art.colors)
  const [sampling, sample] = useState(false)
  const [expanded, expand] = useState(false)
  const [added, setAdded] = useState<string[]>([])
  const [unavailable, markBroken] = useState(false)
  const colorsShown = [...added, ...colors.filter((color) => !added.includes(color))].slice(0, 5)
  const isCover = p.cover === art.image
  const onCanvas = p.cards.some((c) => c.image === art.image)
  const onBoard = p.cards.some((c) => c.kind === 'palette' && colorsShown.join() === c.colors?.join())
  const stored = p.references?.some((r) => r.image === art.image)
  useEffect(() => {
    if (art.colors.length) return
    let active = true
    extract(art.image)
      .then((found) => {
        if (active) setColors(found)
      })
      .catch(() => {
        if (active) markBroken(true)
      })
    return () => {
      active = false
    }
  }, [art.image, art.colors.length])

  function place(card: Card) {
    const pos = spaceFor(p.cards, card.w, card.h)
    update({ cards: [...p.cards, { ...card, ...pos }] }, 'Added “' + card.title + '” to the canvas')
    report('Added to the idea canvas')
  }

  async function copyColor(color: string) {
    try {
      await navigator.clipboard.writeText(color)
      report('Copied ' + color)
    } catch {
      report('Selected color ' + color)
    }
  }
  const title = art.title || 'Untitled reference'
  function saveCover() {
    const ref = { id: uid(), image: art.image, title, colors }
    const keep = !stored && !library.some((l) => l.image === art.image)
    update(
      { cover: art.image, coverFocus: undefined, ...(keep ? { references: [ref, ...(p.references || [])] } : {}) },
      'Set “' + title + '” as project cover',
    )
    report('Project cover updated')
  }

  return (
    <article className="ml-art-print">
      <div className="ml-art-visual">
        <div className="ml-art-mat">
          {unavailable ? (
            <span>Reference unavailable</span>
          ) : (
            <img
              alt={title}
              src={art.image}
              draggable={false}
              onError={() => markBroken(true)}
              className={sampling ? 'ml-art-sampling' : ''}
              onClick={(e) => {
                if (!sampling) {
                  expand(true)
                  return
                }
                const rect = e.currentTarget.getBoundingClientRect()
                const color = pick(
                  e.currentTarget,
                  (e.clientX - rect.left) / rect.width,
                  (e.clientY - rect.top) / rect.height,
                )
                if (color) {
                  setAdded((prev) => [color, ...prev.filter((c) => c !== color)].slice(0, 5))
                  report('Sampled ' + color + ' · Save the palette to keep it')
                  sample(false)
                } else report('Pick a nontransparent pixel')
              }}
            />
          )}
          <Icon title="Enlarge reference" disabled={unavailable} onClick={() => expand(true)}>
            <Maximize2 />
          </Icon>
        </div>
        <div className="ml-art-row">
          <h3>{title}</h3>
          {stored && (
            <Icon
              title="Remove from reference library"
              onClick={() => {
                if (
                  confirm(
                    'Remove this reference from the library? Any copies on your canvas or project cover will stay.',
                  )
                ) {
                  update(
                    { references: p.references!.filter((ref) => ref.image !== art.image) },
                    'Removed “' + title + '” from the library',
                  )
                }
              }}
            >
              <Trash2 />
            </Icon>
          )}
        </div>
      </div>
      <div className="ml-art-info">
        <div className="ml-art-row">
          <span className="ml-art-label">{sampling ? 'Pick a color on the image' : 'Color palette'}</span>
          <div>
            {added.length > 0 && (
              <button className="ml-art-reset" onClick={() => setAdded([])}>
                Reset
              </button>
            )}
            <Icon
              title="Pick a color on the image"
              disabled={unavailable}
              aria-pressed={sampling}
              onClick={() => sample(!sampling)}
            >
              <Pipette />
            </Icon>
          </div>
        </div>
        {colorsShown.length > 0 && (
          <div className="ml-art-swatches">
            {colorsShown.map((color) => (
              <button
                key={color}
                style={{ backgroundColor: color }}
                aria-label={'Copy ' + color}
                title={'Copy ' + color}
                onClick={() => copyColor(color)}
              >
                <span>{color}</span>
              </button>
            ))}
          </div>
        )}
        <div className="ml-art-buttons">
          <button
            className="ml-btn ml-use-palette"
            disabled={!colorsShown.length}
            onClick={() => openPalette(colorsShown)}
          >
            <Pipette /> Use in game palette
          </button>
          <button
            className="ml-btn"
            disabled={!colorsShown.length}
            onClick={() =>
              onBoard
                ? navigate('canvas')
                : place({
                    id: uid(),
                    kind: 'palette',
                    title: title.slice(0, 65) + ' palette',
                    x: 0,
                    y: 0,
                    w: 236,
                    h: 150,
                    colors: colorsShown,
                  })
            }
          >
            {onBoard ? <ArrowUpRight /> : <Palette />}
            {onBoard ? 'View palette' : 'Save palette'}
          </button>
          <button
            className="ml-btn"
            disabled={unavailable}
            onClick={() => (onCanvas ? navigate('canvas') : place(photo(title, art.image)))}
          >
            {onCanvas ? <ArrowUpRight /> : <Plus />}
            {onCanvas ? 'On canvas' : 'Add to canvas'}
          </button>
          <button className="ml-btn" disabled={isCover || unavailable} onClick={saveCover}>
            {isCover ? <Check /> : <Star />}
            {isCover ? 'Project cover' : 'Set as cover'}
          </button>
          <button
            className="ml-btn"
            disabled={unavailable}
            onClick={() =>
              ask(
                'Explore a visual direction for ' +
                  p.name +
                  ' inspired by “' +
                  title +
                  '”. Suggest a palette, lighting and materials.' +
                  (p.artNotes ? '\nArt direction notes\n' + p.artNotes.slice(0, 1500) : ''),
                art.image,
              )
            }
          >
            <CodexLogo /> Ask Codex
          </button>
        </div>
      </div>
      {expanded && (
        <Modal title={title} wide close={() => expand(false)}>
          <img className="ml-art-large" src={art.image} alt={title} />
        </Modal>
      )}
    </article>
  )
}

export default function Art(props: ArtProps) {
  const { project: p, update, ask, status, connect, navigate } = props
  const canGenerate = status.available && status.images !== false
  const [samples, includeSamples] = useState(false)
  const art = gallery(p, samples)
  const [chosen, choose] = useState(art.find((a) => a.image === p.cover)?.id || art[0]?.id)
  const [opponent, setOpponent] = useState<string>()
  const [media, openMedia] = useState<string>()
  const librarySize = (p.mediaLibrary?.models?.length ?? 0) + (p.mediaLibrary?.sounds?.length ?? 0)
  const [samplesForGame, openPalette] = useState<string[]>()
  useEffect(() => {
    if (props.jump) {
      if (props.jump.id.startsWith('media/')) {
        openMedia(props.jump.id.slice(6))
        return
      }
      if (props.jump.id === 'palette/game') {
        openPalette([])
        return
      }
      choose(props.jump.id)
      setOpponent(undefined)
    }
  }, [props.jump])
  const active = art.find((a) => a.id === chosen) || art[0]
  const other = art.find((a) => a.id === opponent && a !== active)
  const matchesByTitle = p.sections.filter((s) => sectionName(s.title) === 'art direction')
  const existing = matchesByTitle.find((s) => s.locked) || matchesByTitle[0]
  const [draft, write] = useState<string>()
  const saved = p.artNotes ?? existing?.body ?? ''
  const notes = draft ?? saved
  const [dialog, setDialog] = useState<'generate' | 'doc'>()
  const [prompt, setPrompt] = useState('')
  const [working, setWorking] = useState(false)
  const [issue, setIssue] = useState('')
  const [message, report] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => report(''), 3000)
    return () => clearTimeout(timer)
  }, [message])
  useEffect(() => {
    strip.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active?.id])

  function close() {
    request.current?.abort()
    setDialog(undefined)
    setIssue('')
    setWorking(false)
  }
  async function saveArt(image: string, title: string, signal: AbortSignal) {
    const current = art.find((a) => a.image === image)
    if (current) {
      choose(current.id)
      report('Already in your library')
    } else {
      const colors = await extract(image)
      if (signal.aborted) return
      const item = { image, title: title.trim().slice(0, 90) || 'New reference', colors, id: uid() }
      update({ references: [item, ...(p.references || [])] }, 'Added reference “' + item.title + '”')
      choose(item.id)
    }
    setOpponent(undefined)
  }
  async function generate() {
    if (!canGenerate || !prompt.trim() || working) return
    const controller = new AbortController()
    request.current = controller
    setWorking(true)
    setIssue('')
    try {
      const image = await generateImage(prompt.trim(), controller.signal)
      await saveArt(image, prompt, controller.signal)
      setPrompt('')
      close()
    } catch (error) {
      if (!controller.signal.aborted) {
        setIssue((error as Error).message)
        setWorking(false)
      }
    }
  }
  async function upload(file?: File) {
    if (!file || working) return
    const controller = new AbortController()
    request.current = controller
    setWorking(true)
    let data = ''
    await chooseImage(file, (image) => {
      data = image
    })
    if (data && !controller.signal.aborted) {
      try {
        await saveArt(data, file.name.replace(/\.[^.]+$/, ''), controller.signal)
      } catch {
        report('Unable to read image data')
      }
    }
    setWorking(false)
  }
  function addNotes() {
    if (!notes.trim() || existing?.locked) return
    const next = existing
      ? { ...existing, body: notes.trim(), status: 'Proposed' as const }
      : section('Art direction', notes.trim())
    update(
      { sections: existing ? p.sections.map((s) => (s === existing ? next : s)) : [...p.sections, next] },
      'Updated the Art direction section',
    )
    close()
    report('Design document updated')
  }
  const matches = existing?.body === notes.trim()
  const openDoc = matches || existing?.locked
  return (
    <div
      className="ml-art"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!dialog && !samplesForGame) upload(e.dataTransfer.files[0])
      }}
    >
      <div className="ml-art-body">
        <div className="ml-art-row ml-art-head">
          <h2>Reference library</h2>
          <div>
            <button className="ml-btn" disabled={working} onClick={() => input.current?.click()}>
              <Upload />
              {working && !dialog ? 'Reading…' : 'Upload'}
            </button>
            <input
              type="file"
              ref={input}
              aria-label="Upload reference"
              hidden
              accept="image/*"
              onChange={(e) => {
                upload(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <button
              className="ml-btn primary"
              disabled={working}
              onClick={() => {
                if (!canGenerate) {
                  connect()
                  return
                }
                if (!prompt)
                  setPrompt(
                    (
                      'Concept art for ' +
                      p.name +
                      '. ' +
                      (p.gamePalette ? 'Game palette · ' + paletteText(p.gamePalette) + '\n' : '') +
                      p.description +
                      '\n' +
                      notes
                    ).slice(0, 4000),
                  )
                setDialog('generate')
              }}
            >
              <Sparkles />
              Generate
            </button>
          </div>
        </div>
        {status.available && !canGenerate && (
          <p>
            Image generation is unavailable on this connection. Upload a reference or{' '}
            <button className="ml-link" onClick={connect}>
              check settings
            </button>
            .
          </p>
        )}
        <button className="gp-open" onClick={() => openPalette([])} aria-label="Game palette">
          <Palette />
          <b>Game palette</b>
          {p.gamePalette ? <Swatches palette={p.gamePalette} /> : <span>Choose colors for your game</span>}
          <ArrowUpRight />
        </button>
        <button className="gp-open" onClick={() => openMedia('library')} aria-label="Model and sound library">
          <Library />
          <b>Model and sound library</b>
          <span>
            {librarySize
              ? librarySize + (librarySize === 1 ? ' file' : ' files') + ' in this project'
              : 'Collect files for games and tools'}
          </span>
          <ArrowUpRight />
        </button>
        <div className="ml-art-options">
          <span>{p.name}</span>
          <label>
            <input
              type="checkbox"
              checked={samples}
              onChange={(e) => {
                includeSamples(e.target.checked)
                setOpponent(undefined)
              }}
            />{' '}
            Show sample art
          </label>
        </div>
        {active ? (
          <>
            <div className="ml-art-gallery" ref={strip}>
              {art.map((item, i) => (
                <button
                  key={item.id}
                  title={item.title}
                  aria-label={item.title}
                  aria-pressed={item === active || item === other}
                  onClick={() => {
                    if (other && item !== active) setOpponent(item.id)
                    else choose(item.id)
                  }}
                >
                  <img alt="" src={item.image} />
                  {item.image === p.cover && <Star fill="currentColor" />}
                  {other && (item === active || item === other) && <b>{item === active ? 'A' : 'B'}</b>}
                  <span>{String(i + 1).padStart(2, '0')}</span>
                </button>
              ))}
              <button
                className="ml-art-upload"
                title="Add a reference image"
                aria-label="Add a reference image"
                disabled={working}
                onClick={() => input.current?.click()}
              >
                <ImagePlus />
              </button>
            </div>
            <div className="ml-art-row ml-art-comparison">
              {other ? (
                <button
                  className="ml-btn"
                  onClick={() => {
                    choose(other.id)
                    setOpponent(active.id)
                  }}
                >
                  <ArrowLeftRight />
                  Swap
                </button>
              ) : (
                <span className="ml-art-label">
                  {active.image === p.cover
                    ? 'Project cover'
                    : library.some((a) => a.image === active.image)
                      ? 'Studio collection'
                      : 'Project reference'}
                </span>
              )}
              {other && <span>Select a thumbnail to change B</span>}
              <button
                className="ml-btn"
                aria-pressed={!!other}
                disabled={art.length < 2}
                title={art.length < 2 ? 'Add a second reference to compare' : undefined}
                onClick={() => setOpponent(other ? undefined : art.find((a) => a !== active)!.id)}
              >
                <Columns2 />
                {other ? 'Done' : 'Compare'}
              </button>
            </div>
            <div className={'ml-art-display' + (other ? ' comparing' : '')}>
              {[active, ...(other ? [other] : [])].map((item) => (
                <ArtPrint key={item.id} art={item} studio={props} report={report} openPalette={openPalette} />
              ))}
            </div>
          </>
        ) : (
          <div className="ml-art-empty">
            <ImagePlus />
            <h3>Find the look of your game</h3>
            <p>
              Drop in a reference or capture a storyboard frame. Sample its colors, compare ideas and set a cover
              for your studio.
            </p>
            <button className="ml-btn" disabled={working} onClick={() => input.current?.click()}>
              <Upload /> Add a reference image
            </button>
          </div>
        )}
        <div className="ml-art-notes">
          <div className="ml-art-row">
            <h3>Art direction notes</h3>
            <Icon
              title="Develop these notes with Codex"
              onClick={() =>
                ask(
                  'Build an art direction brief for ' +
                    p.name +
                    (active ? ' based on this image and these notes.\n' : ' using these notes.\n') +
                    notes.slice(0, 3000),
                  active?.image,
                )
              }
            >
              <CodexLogo />
            </Icon>
          </div>
          <textarea
            aria-label="Art direction notes"
            value={notes}
            rows={3}
            maxLength={10000}
            placeholder="Describe the colors, textures and moods to carry into your game…"
            onChange={(e) => write(e.target.value)}
            onBlur={() => {
              if (notes !== saved) update({ artNotes: notes }, 'Edited art direction notes')
              write(undefined)
            }}
          />
          <div className="ml-art-row">
            <span>
              {existing?.locked
                ? 'Unlock Art direction in the design doc to revise it.'
                : matches
                  ? 'In your design doc'
                  : 'Notes save when you leave the field.'}
            </span>
            <button
              className="ml-btn"
              disabled={!openDoc && !notes.trim()}
              onClick={() => (openDoc ? navigate('doc') : existing ? setDialog('doc') : addNotes())}
            >
              <BookOpen />
              {openDoc ? 'View doc' : existing ? 'Update doc' : 'Add to doc'}
            </button>
          </div>
        </div>
      </div>
      {media && (
        <MediaPanel
          project={p}
          owner="library"
          initial={media}
          items={p.mediaLibrary ?? {}}
          original={p.mediaLibrary ?? {}}
          close={() => openMedia(undefined)}
          save={(next) => {
            const any = !!(next.models?.length || next.sounds?.length)
            update(
              { mediaLibrary: any ? next : undefined },
              'Updated model and sound library',
              'Before library edit',
            )
            report(any ? 'Saved in this project' : 'Library cleared')
          }}
        />
      )}
      {samplesForGame && (
        <GamePaletteDialog {...props} initial={samplesForGame} close={() => openPalette(undefined)} />
      )}
      {message && (
        <div className="ml-art-message" role="status">
          {message}
        </div>
      )}
      {dialog === 'doc' && (
        <Modal title="Update art direction?" close={close}>
          <p>These notes will replace the Art direction section and return it to Proposed for review.</p>
          <div className="ml-actions">
            <button className="ml-btn" onClick={close}>
              Cancel
            </button>
            <button className="ml-btn primary" onClick={addNotes}>
              Update section
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'generate' && (
        <Modal title="Generate concept art" close={close}>
          <form
            className="ml-stack"
            onSubmit={(e) => {
              e.preventDefault()
              generate()
            }}
          >
            <label>
              Image prompt
              <textarea
                required
                rows={6}
                autoFocus
                value={prompt}
                disabled={working}
                maxLength={4000}
                onChange={(e) => setPrompt(e.target.value)}
              />
            </label>
            <p>
              {status.provider === 'codex'
                ? 'Codex sends this prompt to OpenAI using your ChatGPT sign-in. Plan limits apply.'
                : 'This prompt goes to OpenAI. Image generation may incur API charges.'}
            </p>
            {issue && <p role="alert">{issue}</p>}
            <div className="ml-actions">
              <button type="button" className="ml-btn" onClick={close}>
                Cancel
              </button>
              <button className="ml-btn primary" disabled={!canGenerate || working || !prompt.trim()}>
                <Sparkles />
                {working ? 'Generating…' : 'Generate image'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
