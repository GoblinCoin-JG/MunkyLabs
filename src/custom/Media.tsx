import { useRef, useState, useMemo } from 'react'
import { Box, Check, Library, Download, Music2, Replace, Trash2, Upload } from 'lucide-react'
import { Icon, Modal } from '../ui'
import { saveFile } from '../director/drawing'
import {
  mediaTitle,
  seconds,
  soundData,
  maxBankSeconds,
  type Media,
  type SoundAsset,
} from '../engine/cartridge/media'
import { ModelPreview, SoundPreview } from './MediaPreview'
import { importSound } from './importSound'
import LibraryPicker from './LibraryPicker'
import { all, same, firstAvailable, isModel, projectMedia, type Item, type Mode } from './library'
import type { Project } from '../types'
import './media.css'

type Props = {
  items: Media
  original: Media
  close: () => void
  project: Project
  owner?: string
  initial?: string
  stage?: (media?: Media) => void
  save?: (media: Media) => void
}
const fileKind = (type: Mode) => (type === 'models' ? '.obj,.glb' : '.wav,.mp3,.ogg')
function download(item: Item) {
  const file = item.title.replace(/[^a-z0-9_-]+/gi, '-') || item.key
  if (isModel(item)) saveFile(new Blob([item.geometry], { type: 'text/plain' }), file + '.obj')
  else saveFile(new Blob([soundData(item.audio).buffer as ArrayBuffer], { type: 'audio/wav' }), file + '.wav')
}
export default function MediaPanel({ items, original, close, stage, save, project, owner, initial }: Props) {
  const library = owner === 'library'
  const [list, change] = useState<Item[]>(() => all(items))
  const [selected, select] = useState<string | undefined>(list.find((a) => a.key === initial)?.key ?? list[0]?.key)
  const [picking, browse] = useState(false)
  const choices = useMemo(() => projectMedia(project, owner), [project, owner])
  const [busy, loading] = useState(false)
  const [error, report] = useState('')
  const [confirm, ask] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const target = useRef<{ mode: Mode; replace?: Item }>({ mode: 'models' })
  const current = list.find((a) => a.key === selected)
  const related = current
    ? choices.filter(({ item }) =>
        isModel(current)
          ? isModel(item) && item.geometry === current.geometry
          : !isModel(item) && item.audio === current.audio,
      )
    : []
  const existing = all(original)
  const dirty = (other: Item[]) =>
    list.length !== other.length ||
    list.some(
      (a) =>
        !same(
          a,
          other.find((b) => b.key === a.key),
        ),
    )
  const edited = dirty(existing)
  const removed = existing.some((a) => !list.some((b) => a.key === b.key))
  const ready = !busy && list.every((a) => mediaTitle(a.title))
  const length = list.reduce((sum, a) => sum + (isModel(a) ? 0 : seconds(a.audio)), 0)
  function dismiss() {
    if (picking) {
      browse(false)
      return
    }
    if (dirty(all(items))) ask(true)
    else close()
  }
  function clean() {
    const models = list.filter(isModel).map((a) => ({ ...a, title: a.title.trim() }))
    const sounds = list.filter((a): a is SoundAsset => !isModel(a)).map((a) => ({ ...a, title: a.title.trim() }))
    return { models: models.length ? models : undefined, sounds: sounds.length ? sounds : undefined }
  }
  function choose(mode: Mode, replace?: Item) {
    target.current = { mode, replace }
    if (!input.current) return
    input.current.accept = fileKind(mode)
    input.current.multiple = !replace
    input.current.click()
  }
  async function add(files: File[], mode?: Mode, replace?: Item) {
    if (!files.length || busy) return
    report('')
    loading(true)
    try {
      let next = list.slice()
      let focus
      for (const file of files) {
        const group = mode || (/\.(glb|obj)$/i.test(file.name) ? 'models' : 'sounds')
        const key = replace?.key || firstAvailable(group, next)
        if (!key) throw Error(group === 'models' ? 'Choose up to four models.' : 'Choose up to six clips.')
        if (file.size > 8 * 1024 * 1024) throw Error('Choose files up to 8 MB each.')
        const title =
          replace?.title ||
          file.name
            .replace(/\.[^.]*$/, '')
            .slice(0, 100)
            .trim() ||
          key
        const item: Item =
          group === 'models'
            ? {
                key,
                title,
                color: replace && isModel(replace) ? replace.color : '#87ddc6',
                geometry: (await import('./importModel')).importGeometry(await file.arrayBuffer(), file.name),
              }
            : {
                key,
                title,
                gain: replace && !isModel(replace) ? replace.gain : 0.75,
                audio: await importSound(file),
              }
        next = replace ? next.map((a) => (a.key === key ? item : a)) : [...next, item]
        if (next.reduce((s, a) => s + (isModel(a) ? 0 : seconds(a.audio)), 0) > maxBankSeconds)
          throw Error('Choose clips totaling up to 90 seconds.')
        focus ??= key
      }
      change(next)
      select(focus)
    } catch (reason) {
      report(reason instanceof Error ? reason.message : 'Could not import this file.')
    } finally {
      loading(false)
    }
  }
  function set(item: Item) {
    change(list.map((a) => (item.key === a.key ? item : a)))
  }
  return (
    <Modal
      title={picking ? 'Choose from this project' : library ? 'Model and sound library' : 'Models & sound'}
      close={dismiss}
      wide
    >
      {picking ? (
        <LibraryPicker
          list={list}
          options={choices}
          cancel={() => browse(false)}
          apply={(next, key) => {
            change(next)
            select(key)
            report('')
            browse(false)
          }}
        />
      ) : (
        <>
          <div
            className="cm-studio"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (!confirm) void add(Array.from(e.dataTransfer.files))
            }}
          >
            <p>
              {library
                ? 'Collect models and sounds here before you build. In a game or tool, open Models & sound and choose from this project.'
                : 'Drop files here or import them below. Codex gets the names and keys you choose. The files stay local.'}
            </p>
            {!!choices.length && (
              <button className="ml-btn cm-choose" disabled={busy || confirm} onClick={() => browse(true)}>
                <Library />
                Choose from this project
              </button>
            )}
            <input
              type="file"
              hidden
              ref={input}
              aria-label="Choose media"
              onChange={(e) => {
                const { mode, replace } = target.current
                void add(Array.from(e.target.files || []), mode, replace)
                e.target.value = ''
              }}
            />
            <div className="cm-layout">
              <div className="cm-sidebar">
                {(['models', 'sounds'] as const).map((mode) => {
                  const model = mode === 'models'
                  const group = list.filter((a) => isModel(a) === model)
                  return (
                    <section key={mode}>
                      <div className="cm-line">
                        <b>{model ? '3D models' : 'Sound clips'}</b>
                        <small>
                          {group.length} / {model ? 4 : 6}
                        </small>
                      </div>
                      {group.map((a) => (
                        <button
                          key={a.key}
                          aria-pressed={a.key === selected}
                          className="cm-row"
                          onClick={() => {
                            select(a.key)
                            report('')
                          }}
                        >
                          {isModel(a) ? <Box /> : <Music2 />}
                          <span>
                            {a.title || a.key}
                            <small>{a.key}</small>
                          </span>
                        </button>
                      ))}
                      <button
                        className="ml-btn"
                        disabled={busy || !firstAvailable(mode, list)}
                        onClick={() => choose(mode)}
                      >
                        <Upload size={15} />
                        {model ? 'Import model' : 'Import sound'}
                      </button>
                      <small>
                        {model
                          ? 'OBJ or GLB · 16k triangles · 8 MB each. Imported as static geometry with one tint.'
                          : 'WAV, MP3 or OGG · 30 s per clip · ' + length.toFixed(1) + ' / 90 s used.'}
                      </small>
                    </section>
                  )
                })}
              </div>
              {current ? (
                <div key={current.key} className="cm-inspector">
                  {isModel(current) ? <ModelPreview item={current} /> : <SoundPreview item={current} />}
                  <label>
                    Name for {current.key}
                    <input
                      disabled={busy}
                      value={current.title}
                      maxLength={100}
                      placeholder="Short description"
                      onChange={(e) => set({ ...current, title: e.target.value })}
                    />
                  </label>
                  {isModel(current) ? (
                    <label className="cm-line">
                      Model tint
                      <input
                        type="color"
                        disabled={busy}
                        value={current.color}
                        onChange={(e) => set({ ...current, color: e.target.value })}
                      />
                    </label>
                  ) : (
                    <label>
                      Clip volume · {Math.round(current.gain * 100)}%
                      <input
                        disabled={busy}
                        aria-label="Clip volume"
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(current.gain * 100)}
                        onChange={(e) => set({ ...current, gain: +e.target.value / 100 })}
                      />
                    </label>
                  )}
                  {!!related.length && (
                    <details className="cm-related">
                      <summary>Also saved in this project · {related.length}</summary>
                      <ul>
                        {related.map(({ item, source, from }) => (
                          <li key={source}>
                            {from} · {item.title} ({item.key})
                          </li>
                        ))}
                      </ul>
                      <small>Each use has its own settings.</small>
                    </details>
                  )}
                  <div className="cm-line">
                    <button
                      className="ml-link row"
                      disabled={busy}
                      onClick={() => choose(isModel(current) ? 'models' : 'sounds', current)}
                    >
                      <Replace size={15} />
                      Replace file
                    </button>
                    <div className="row">
                      <Icon title={'Download ' + current.key} onClick={() => download(current)}>
                        <Download />
                      </Icon>
                      <Icon
                        title={'Remove ' + current.key}
                        disabled={busy}
                        onClick={() => {
                          const kept = list.filter((a) => a !== current)
                          change(kept)
                          select(kept[0]?.key)
                        }}
                      >
                        <Trash2 />
                      </Icon>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="cm-blank">
                  <Box />
                  <b>Bring a scene to life</b>
                  <small>
                    Import a model to inspect its shape and tint, or a clip to hear it and set the volume.
                  </small>
                </div>
              )}
            </div>
            {busy && <small role="status">Preparing local files…</small>}
            {error && <p role="alert">{error}</p>}
            {!ready && !busy && <p role="alert">Give each file a name.</p>}
            {confirm ? (
              <div className="cm-bottom">
                <span>Discard changes to these files?</span>
                <button className="ml-btn" onClick={() => ask(false)}>
                  Keep editing
                </button>
                <button className="ml-btn" onClick={close}>
                  Discard
                </button>
              </div>
            ) : (
              <>
                <small>
                  {library
                    ? 'Changes here leave existing games and tools untouched.'
                    : removed
                      ? 'Removing a saved key needs a preview so Codex can update the game code.'
                      : save
                        ? 'Save to keep the files here. Replacing a key updates its use immediately. Describe where to use new files in your next preview.'
                        : 'Choose files for the next preview, then describe how to use them in your request.'}
                </small>
                <div className="cm-bottom">
                  {edited && stage && (
                    <button
                      className="ml-link"
                      onClick={() => {
                        stage(undefined)
                        close()
                      }}
                    >
                      Reset selection
                    </button>
                  )}
                  {save && (library || !removed) && (
                    <button
                      className={library ? 'ml-btn primary' : 'ml-btn'}
                      disabled={!ready || !edited}
                      onClick={() => {
                        save(clean())
                        close()
                      }}
                    >
                      <Check size={15} />
                      {library ? 'Save library' : 'Save media'}
                    </button>
                  )}
                  {stage ? (
                    <button
                      className="ml-btn primary"
                      disabled={!ready}
                      onClick={() => {
                        stage(edited ? clean() : undefined)
                        close()
                      }}
                    >
                      Use in next preview
                    </button>
                  ) : null}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </Modal>
  )
}
