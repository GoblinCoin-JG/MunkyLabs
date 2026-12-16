import { useRef, useState, useMemo } from 'react'
import { AnimationEditor } from './AnimationEditor'
import type { SpriteSheet } from '../engine/cartridge/sheets'
import { Upload, X, Film } from 'lucide-react'
import { gallery } from '../art/gallery'
import { attachment } from '../ai'
import { readAssets } from '../engine/cartridge/assets'
import type { Cartridge } from '../engine/cartridge'
import { fileData } from '../model'
import type { Project } from '../types'
import { Icon, Modal } from '../ui'

type Art = NonNullable<Cartridge['assets']>
type Props = {
  project: Project
  owner?: string
  items: Art
  original: Art
  close: () => void
  stage: (items?: Art) => void
  replace?: (items: Art) => void
}

function freeKey(assets: Art) {
  for (let i = 1; i <= 8; i++) if (!assets.some((a) => a.key === 'art' + i)) return 'art' + i
}
export default function Artwork({ project, owner, items, original, close, stage, replace }: Props) {
  const [assets, change] = useState(items)
  const [animating, animate] = useState<string>()
  const [png, preserve] = useState(false)
  const [keep, retain] = useState(true)
  const editing = assets.find((a) => a.key === animating)
  const [target, select] = useState<string>()
  const [busy, loading] = useState(false)
  const [error, report] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const [query, search] = useState('')
  const [confirm, ask] = useState(false)
  const images = useMemo(() => gallery(project, owner, true), [project, owner])
  const visible = images.filter(({ title, from }) =>
    [title, from].join(' ').toLowerCase().includes(query.toLowerCase().trim()),
  )
  const next = target || freeKey(assets)
  const prior = assets.find((a) => a.key === target)?.sheet
  const missing = project.cartridges
    ?.find((c) => c.id === owner)
    ?.systems?.flatMap((s) => (s.kind === 'stage' ? s.value : []))
    .find((r) => r.clip && !assets.find((a) => a.key === r.shape)?.sheet?.clips.some((c) => c.name === r.clip))
  const different = (other: Art) =>
    assets.length !== other.length ||
    assets.some(
      (a, i) =>
        a.key !== other[i]?.key ||
        a.title.trim() !== other[i]?.title ||
        a.image !== other[i]?.image ||
        JSON.stringify(a.sheet) !== JSON.stringify(other[i]?.sheet),
    )
  const changed = different(original)
  const removed = original.some((a) => !assets.some((v) => v.key === a.key))
  const ready = !busy && !target && assets.every((a) => a.title.trim() && !/[\u0000-\u001f]/.test(a.title))
  const trimmed = assets.map((a) => ({ ...a, title: a.title.trim() }))
  function dismiss() {
    if (different(items)) ask(true)
    else close()
  }
  async function add(title: string, source: string | File, sheet?: SpriteSheet) {
    if (!next || busy) return
    report('')
    loading(true)
    try {
      let image: string
      if (typeof source === 'string') {
        image = source.startsWith('data:image/') ? source : await attachment(source)
        if (!readAssets([{ key: next, title: 'Artwork', image }])) {
          const data = await fetch(image)
          image = await fileData(await data.blob())
        }
      } else {
        if (!/^image\/(png|webp|jpeg)$/.test(source.type) || source.size > 20_000_000)
          throw Error('Choose a PNG, JPEG or WebP file under 20 MB.')
        image = await fileData(source, 1536, png)
      }
      const clips = keep && prior ? prior : sheet
      const item = {
        key: next,
        title: title.trim().slice(0, 100) || 'Artwork',
        image,
        ...(clips ? { sheet: clips } : {}),
      }
      const result = target ? assets.map((a) => (a.key === target ? item : a)) : [...assets, item]
      if (!readAssets(result.map((a) => ({ ...a, title: a.title.trim() || 'Artwork' }))))
        throw Error(
          clips
            ? 'Check the image size and the clip grid. Try a smaller file or turn off Keep existing clips.'
            : 'These images could not be included. Try a smaller image or a different file.',
        )
      change(result)
      select(undefined)
    } catch (e) {
      report(e instanceof Error ? e.message : 'Choose a different image.')
    } finally {
      loading(false)
    }
  }
  if (editing)
    return (
      <AnimationEditor
        art={editing}
        close={() => animate(undefined)}
        apply={(sheet) => {
          change(assets.map((a) => (a === editing ? { ...a, sheet } : a)))
          animate(undefined)
          ask(false)
        }}
      />
    )
  return (
    <Modal wide title="Scene artwork" close={dismiss}>
      <div className="ct-art">
        <p>
          Add up to eight images. Use Animate for a grid of frames. Codex gets names, keys and clip settings. Use
          Attach reference to share a picture.
        </p>
        {assets.map((a) => (
          <div key={a.key} className="ct-art-item" data-selected={target === a.key}>
            <img src={a.image} alt="" />
            <label>
              <b>{a.key}</b>
              <input
                aria-label={'Name for ' + a.key}
                value={a.title}
                maxLength={100}
                placeholder="Short description"
                disabled={busy}
                onChange={(e) =>
                  change(assets.map((v) => (v.key === a.key ? { ...v, title: e.target.value } : v)))
                }
              />
            </label>
            <div className="sa-buttons">
              <button
                className="ml-link"
                disabled={busy || !!target}
                onClick={() => animate(a.key)}
                aria-label={'Animate ' + a.key}
              >
                <Film size={15} />{' '}
                {a.sheet
                  ? a.sheet.clips.length + ' ' + (a.sheet.clips.length === 1 ? 'clip' : 'clips')
                  : 'Animate'}
              </button>
              <button
                type="button"
                className="ml-link"
                disabled={busy}
                onClick={() => {
                  retain(true)
                  select(target === a.key ? undefined : a.key)
                  report('')
                }}
              >
                {target === a.key ? 'Cancel' : 'Replace'}
              </button>
              <Icon
                title={'Remove ' + a.key}
                disabled={busy}
                onClick={() => {
                  change(assets.filter((v) => v.key !== a.key))
                  select(undefined)
                  report('')
                }}
              >
                <X />
              </Icon>
            </div>
          </div>
        ))}
        {next && (
          <>
            <input
              ref={input}
              hidden
              type="file"
              accept="image/png,image/webp,image/jpeg"
              aria-label="Import artwork"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void add(file.name.replace(/\.[^.]+$/, ''), file)
                e.target.value = ''
              }}
            />
            <button type="button" className="ml-btn" disabled={busy} onClick={() => input.current?.click()}>
              <Upload />
              {busy ? 'Reading image…' : target ? 'Upload replacement for ' + target : 'Upload image'}
            </button>
            <label className="sa-png">
              <input type="checkbox" checked={png} onChange={(e) => preserve(e.target.checked)} />
              Use lossless PNG for uploads · Up to 1536 px per side
            </label>
            {prior && (
              <label className="sa-png">
                <input type="checkbox" checked={keep} onChange={(e) => retain(e.target.checked)} />
                Keep existing clips · {prior.columns} × {prior.rows} grid
              </label>
            )}
            {!!images.length && (
              <>
                <b>{target ? 'Replace ' + target + ' with a project image' : 'Choose from this project'}</b>
                <input
                  type="search"
                  aria-label="Search project images"
                  placeholder="Search by image, game or tool"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                {!visible.length && <p role="status">No matching images.</p>}
                <div className="ct-art-grid">
                  {visible.map(({ title, image, from, sheet }, i) => (
                    <button
                      type="button"
                      disabled={busy}
                      key={i}
                      title={from ? title + ' · ' + from : title}
                      onClick={() => void add(title, image, sheet)}
                    >
                      <img src={image} loading="lazy" alt="" />
                      <span>{title}</span>
                      {from && <span>{from}</span>}
                      {sheet && (
                        <span>
                          {sheet.columns} × {sheet.rows} · Animated
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {removed && <small>Removing saved artwork needs a preview so Codex can update references to it.</small>}
        {!removed && missing && (
          <small role="alert">
            The layer “{missing.label || missing.id}” uses “{missing.clip}” on {missing.shape}. Restore that clip,
            change the layer first or ask Codex to update it in the next preview.
          </small>
        )}
        {confirm ? (
          <div className="cm-bottom">
            <span>Discard changes to this artwork?</span>
            <button className="ml-btn" onClick={() => ask(false)}>
              Keep editing
            </button>
            <button className="ml-btn" onClick={close}>
              Discard
            </button>
          </div>
        ) : (
          <div className="ml-actions">
            {replace && changed && !removed && !missing && (
              <button
                type="button"
                className="ml-btn"
                disabled={!ready}
                onClick={() => {
                  replace(trimmed)
                  close()
                }}
              >
                Save artwork
              </button>
            )}
            <button
              type="button"
              className="ml-btn primary"
              disabled={!ready}
              onClick={() => {
                stage(changed ? trimmed : undefined)
                close()
              }}
            >
              Use in next preview
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
