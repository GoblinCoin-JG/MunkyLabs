import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Plus, Trash2, X, SlidersHorizontal, Library, ChevronRight } from 'lucide-react'
import type { StudioTool } from '../types'
import { uid } from '../model'
import type { GameSettings, ToolKey } from '../ai/types'
import { adaptTool, describe, name, supported, valueOf } from './tools'
import type { Tuning } from './tools'

export function Dialog({ heading, close, children }: { heading: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="ws-dialog"
      aria-label={heading}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div>
        <div className="ws-row">
          <h3>{heading}</h3>
          <button className="ws-icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function ToolEditor({
  edit,
  game,
  save,
  cancel,
  conflict,
}: {
  edit?: StudioTool
  game: GameSettings
  save: (tool: StudioTool) => void
  cancel: () => void
  conflict: (name: string) => boolean
}) {
  const [title, setTitle] = useState(edit?.title || '')
  const [keys, setKeys] = useState<ToolKey[]>(edit?.keys || [])
  const duplicate = title.trim() && conflict(title.trim())
  const removing = edit?.keys.some((k) => !keys.includes(k))
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const tool = adaptTool(
          { id: edit?.id || uid(), title: title.trim(), keys, presets: edit?.presets || [] },
          game.kind,
        )
        if (tool && !duplicate) save(tool)
      }}
    >
      <label className="ws-label">
        Tool name
        <input
          className="ws-input"
          name="title"
          maxLength={60}
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          autoFocus
          placeholder={game.kind === 'puzzle' ? 'Puzzle designer' : 'Atmosphere lab'}
        />
      </label>
      {duplicate && <p role="alert">A tool with this name already exists.</p>}
      <p>Choose controls in the order they should appear.</p>
      <div className="ws-keylist">
        {supported(game.kind).map((key) => (
          <button
            key={key}
            type="button"
            className="ws-btn"
            aria-pressed={keys.includes(key)}
            onClick={() => setKeys(keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key])}
          >
            {keys.includes(key) ? <span>{keys.indexOf(key) + 1}</span> : <Plus />}
            {name(key, game.kind)}
          </button>
        ))}
      </div>
      {removing && (
        <p>Removing a control also removes its values from this tool’s presets. Empty presets will be removed.</p>
      )}
      <footer>
        <button type="button" className="ws-btn" onClick={cancel}>
          Cancel
        </button>
        <button className="ws-btn ws-primary" disabled={!title.trim() || !keys.length || !!duplicate}>
          {edit ? 'Save changes' : 'Create tool'}
        </button>
      </footer>
    </form>
  )
}

export function SavePreset({
  save,
  presets,
  cancel,
}: {
  save: (label: string) => void
  presets: StudioTool['presets']
  cancel: () => void
}) {
  const [label, setLabel] = useState('')
  const existing = presets.some((p) => p.label.toLowerCase() === label.trim().toLowerCase())
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (label.trim() && !existing) save(label.trim())
      }}
    >
      <label className="ws-label">
        Preset name
        <input
          className="ws-input"
          name="preset"
          placeholder="Name this variation"
          value={label}
          autoFocus
          onChange={(e) => setLabel(e.target.value)}
          maxLength={48}
        />
      </label>
      {existing && <p role="alert">A preset with this name already exists.</p>}
      <footer>
        <button type="button" className="ws-btn" onClick={cancel}>
          Cancel
        </button>
        <button className="ws-btn ws-primary" disabled={!label.trim() || existing}>
          Save preset
        </button>
      </footer>
    </form>
  )
}

export function Compare({
  tool,
  base,
  game,
  load,
}: {
  tool: StudioTool
  base: GameSettings
  game: GameSettings
  load: (values: Tuning) => void
}) {
  const options = [
    { label: 'Current game', settings: base },
    { label: 'Preview', settings: game },
    ...tool.presets,
  ]
  const [a, setA] = useState(0)
  const [b, setB] = useState(
    tool.keys.some((k) => valueOf(k, game) !== valueOf(k, base)) || !tool.presets.length ? 1 : 2,
  )
  const aGame = { ...base, ...options[a]?.settings }
  const bGame = { ...base, ...options[b]?.settings }
  return (
    <>
      <div className="ws-compare">
        <div />
        {[a, b].map((index, i) => (
          <select
            className="ws-input"
            key={i}
            aria-label={i ? 'Preset B' : 'Preset A'}
            value={index}
            onChange={(e) => (i ? setB : setA)(Number(e.target.value))}
          >
            {options.map((o, j) => (
              <option key={j} value={j}>
                {o.label}
              </option>
            ))}
          </select>
        ))}
        {tool.keys.map((k) => {
          const before = describe(k, valueOf(k, aGame), base.kind)
          const after = describe(k, valueOf(k, bGame), base.kind)
          return (
            <div className="ws-diff" key={k}>
              <span>{name(k, base.kind)}</span>
              <span>{before}</span>
              <span className={before !== after ? 'changed' : ''}>{after}</span>
            </div>
          )
        })}
        <div />
        {[aGame, bGame].map((choice, i) => (
          <button className="ws-btn" key={i} onClick={() => load(choice)}>
            Use {i ? 'B' : 'A'}
          </button>
        ))}
      </div>
      <p>Choose a variation to preview it before applying it to your game.</p>
    </>
  )
}

export function Picker({
  list,
  current,
  game,
  open,
  library,
  remove,
}: {
  list: StudioTool[]
  current: string
  game: GameSettings
  open: (tool: StudioTool) => void
  library?: boolean
  remove?: (tool: StudioTool) => void
}) {
  return (
    <>
      {library && (
        <p>
          Tools saved in this browser can be copied into any project. Each copy keeps only compatible controls and
          presets.
        </p>
      )}
      {!list.length && (
        <div className="ws-empty">
          <Library />
          Save a tool to your library to reuse it across projects.
        </div>
      )}
      <div className="ws-picker">
        {list.map((tool) => {
          const valid = adaptTool(tool, game.kind)
          return (
            <div key={tool.id}>
              <button className="ws-open" onClick={() => valid && open(valid)} disabled={!valid}>
                <SlidersHorizontal />
                <span>
                  <b>{tool.title}</b>
                  <small>
                    {valid
                      ? [valid.keys.length + ' controls', valid.presets.length + ' presets'].join(' · ')
                      : 'No compatible controls'}
                  </small>
                </span>
                {library ? (
                  <span className="ws-import">Import</span>
                ) : current === tool.id ? (
                  <Check />
                ) : (
                  <ChevronRight />
                )}
              </button>
              {remove && (
                <button
                  className="ws-icon"
                  aria-label={'Remove ' + tool.title + ' from library'}
                  title="Remove from library"
                  onClick={() => remove(tool)}
                >
                  <Trash2 />
                </button>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
