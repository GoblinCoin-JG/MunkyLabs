import { useState, type FormEvent } from 'react'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { Icon, Modal } from '../ui'
import type { Field, GameSystem, Tile } from '../engine/cartridge/systems'
import {
  customFields,
  changeNames,
  newKey,
  planned,
  resizeMap,
  updateField,
  updateTile,
  type Configurable,
  type Grid,
} from './plannerModel'

type Done = (p: GameSystem) => void
const types = { text: 'Text', number: 'Number', choice: 'Options', toggle: 'Switch', color: 'Color' }
function FieldDialog({
  plan,
  field,
  done,
  close,
}: {
  plan: Configurable
  field?: Field
  done: Done
  close: () => void
}) {
  const [name, rename] = useState(field?.label || '')
  const [type, select] = useState<Field['type']>(field?.type || 'number')
  const [error, warn] = useState('')
  const [reset, allow] = useState(false)
  const [options, setOptions] = useState(field?.type === 'choice' ? field.options.join('\n') : '')
  const [numbers, range] = useState(
    field?.type === 'number' ? [field.min, field.max, field.step].map(String) : ['0', '100', '1'],
  )
  function save(e: FormEvent) {
    e.preventDefault()
    const label = name.trim()
    const key =
      field?.key ||
      newKey(
        label,
        plan.fields.map((f) => f.key),
      )
    const [min, max, step] = numbers.map(Number)
    if (
      type === 'number' &&
      (numbers.some((v) => !v.trim()) ||
        min >= max ||
        step <= 0 ||
        step > max - min + 1e-9 ||
        [min, max, step].some((v) => !Number.isFinite(v) || Math.abs(v) > 1000000))
    )
      return warn('Set an increasing range and a positive step that fits inside it.')
    const values = options
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
    if (
      type === 'choice' &&
      (!values.length ||
        values.length > 24 ||
        new Set(values).size !== values.length ||
        values.some((s) => s.length > 60))
    )
      return warn('Enter 1–24 different options of up to 60 characters each.')
    const next: Field =
      type === 'number'
        ? { label, key, type, min, max, step }
        : type === 'choice'
          ? { label, key, type, options: values }
          : { label, key, type }
    try {
      done(updateField(plan, key, next, reset))
    } catch (e) {
      warn((e as Error).message)
    }
  }
  return (
    <Modal title={field ? 'Edit field' : 'Add field'} close={close}>
      <form className="ep-inputs" onSubmit={save}>
        <label>
          Field name
          <input autoFocus value={name} maxLength={60} onChange={(e) => rename(e.target.value)} />
        </label>
        <label>
          Type
          <select value={type} onChange={(e) => select(e.target.value as Field['type'])}>
            {Object.entries(types).map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {type === 'number' && (
          <div className="ep-inline">
            {['Minimum', 'Maximum', 'Step'].map((s, i) => (
              <label key={s}>
                {s}
                <input
                  type="number"
                  step="any"
                  value={numbers[i]}
                  onChange={(e) => range(numbers.map((v, j) => (i === j ? e.target.value : v)))}
                />
              </label>
            ))}
          </div>
        )}
        {type === 'choice' && (
          <label>
            Options, one per line
            <textarea
              rows={5}
              maxLength={1500}
              value={options}
              placeholder={'Spring\nSummer'}
              onChange={(e) => setOptions(e.target.value)}
            />
          </label>
        )}
        {field && (
          <label className="ep-check">
            <input type="checkbox" checked={reset} onChange={(e) => allow(e.target.checked)} /> Reset values that
            no longer fit this field
          </label>
        )}
        {error && <small role="alert">{error}</small>}
        <div className="ml-actions">
          <button className="ml-btn" type="button" onClick={close}>
            Cancel
          </button>
          <button className="ml-btn primary" disabled={!name.trim()}>
            <Check size={16} />
            Use field
          </button>
        </div>
      </form>
    </Modal>
  )
}

function FieldsSetup({ plan, update }: { plan: Configurable; update: Done }) {
  const [edit, set] = useState<Field | 'add'>()
  const [remove, drop] = useState<Field>()
  const fields = customFields(plan),
    limit = plan.kind === 'behavior' ? 3 : plan.kind === 'path' ? 10 : 12
  const canRemove = fields.length > 1 || plan.kind === 'behavior' || plan.kind === 'path'
  return (
    <div className="ep-setup">
      <b>
        {plan.kind === 'behavior' ? 'State values' : plan.kind === 'path' ? 'Extra waypoint fields' : 'Fields'}
      </b>
      <div className="ep-chips">
        {fields.map((f) => (
          <span key={f.key}>
            <button onClick={() => set(f)} aria-label={'Edit field ' + f.label}>
              <Pencil size={13} />
              {f.label} <small>{types[f.type]}</small>
            </button>
            {canRemove && (
              <Icon title={'Remove field ' + f.label} onClick={() => drop(f)}>
                <Trash2 />
              </Icon>
            )}
          </span>
        ))}
        {fields.length < limit && (
          <button className="ml-btn" onClick={() => set('add')}>
            <Plus />
            Add field
          </button>
        )}
      </div>
      {edit && (
        <FieldDialog
          plan={plan}
          field={edit === 'add' ? undefined : edit}
          close={() => set(undefined)}
          done={(value) => {
            update(value)
            set(undefined)
          }}
        />
      )}
      {remove && (
        <Modal title="Remove field?" close={() => drop(undefined)}>
          <p>
            Remove “{remove.label}” and all its starting values from this plan? You can undo this before saving.
          </p>
          <div className="ml-actions">
            <button className="ml-btn" onClick={() => drop(undefined)}>
              Cancel
            </button>
            <button
              className="ml-btn primary"
              onClick={() => {
                update(updateField(plan, remove.key))
                drop(undefined)
              }}
            >
              Remove field
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function NamesSetup({
  plan,
  update,
}: {
  plan: Extract<GameSystem, { kind: 'behavior' | 'stage' | 'scene' }>
  update: Done
}) {
  const [edit, set] = useState<string>()
  const [name, type] = useState('')
  const [error, warn] = useState('')
  const events = plan.kind === 'behavior',
    label = events ? 'event' : 'role'
  const names = plan.kind === 'behavior' ? plan.signals : plan.roles
  function open(old: string) {
    set(old)
    type(old)
    warn('')
  }
  function apply(value: string) {
    try {
      update(changeNames(plan, edit, value))
      set(undefined)
    } catch (e) {
      warn((e as Error).message)
    }
  }
  return (
    <div className="ep-setup">
      <b>{events ? 'Events from the game' : 'Object roles'}</b>
      <div className="ep-chips">
        {names.map((n) => (
          <span key={n}>
            <button aria-label={'Rename ' + label + ' ' + n} onClick={() => open(n)}>
              <Pencil size={13} />
              {n}
            </button>
          </span>
        ))}
        {names.length < (events ? 12 : 16) && (
          <button className="ml-btn" onClick={() => open('')}>
            <Plus />
            Add {label}
          </button>
        )}
      </div>
      {edit !== undefined && (
        <Modal title={(edit ? 'Edit ' : 'Add ') + label} close={() => set(undefined)}>
          <form
            className="ep-inputs"
            onSubmit={(e) => {
              e.preventDefault()
              apply(name)
            }}
          >
            <label>
              {events ? 'Event name' : 'Role name'}
              <input autoFocus maxLength={40} value={name} onChange={(e) => type(e.target.value)} />
            </label>
            {edit && <small>Renaming also updates every use of this {label} in the plan.</small>}
            {error && <small role="alert">{error}</small>}
            <div className="ml-actions">
              {edit && (
                <button type="button" className="ml-link" onClick={() => apply('')}>
                  Remove {label}
                </button>
              )}
              <button className="ml-btn" type="button" onClick={() => set(undefined)}>
                Cancel
              </button>
              <button className="ml-btn primary" disabled={!name.trim()}>
                Use {label}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

function GridSetup({ plan, update }: { plan: Grid; update: Done }) {
  const [tile, select] = useState<Tile>()
  const [size, setSize] = useState<string[]>()
  const [error, warn] = useState('')
  function change(fn: () => GameSystem) {
    try {
      update(fn())
      select(undefined)
      setSize(undefined)
      warn('')
    } catch (e) {
      warn((e as Error).message)
    }
  }
  const w = plan.value[0].length,
    h = plan.value.length
  return (
    <div className="ep-setup">
      <b>Map and tiles</b>
      <div className="ep-chips">
        <button
          className="ml-btn"
          onClick={() => {
            warn('')
            setSize([String(w), String(h)])
          }}
        >
          Resize map · {w} × {h}
        </button>
        {plan.tiles.map((t) => (
          <span key={t.key}>
            <button
              onClick={() => {
                select(t)
                warn('')
              }}
              aria-label={'Edit tile ' + t.label}
            >
              <i style={{ background: t.color }} />
              <Pencil size={13} />
              {t.label}
            </button>
          </span>
        ))}
        {plan.tiles.length < 16 && (
          <button
            className="ml-btn"
            onClick={() => {
              warn('')
              select({ key: '', label: '', color: '#b98a52' })
            }}
          >
            <Plus />
            Add tile
          </button>
        )}
      </div>
      {size && (
        <Modal title="Resize map" close={() => setSize(undefined)}>
          <form
            className="ep-inputs"
            onSubmit={(e) => {
              e.preventDefault()
              change(() => resizeMap(plan, +size[0], +size[1]))
            }}
          >
            <div className="ep-inline">
              {['Columns', 'Rows'].map((s, i) => (
                <label key={s}>
                  {s}
                  <input
                    type="number"
                    min={1}
                    max={i ? 32 : 48}
                    value={size[i]}
                    onChange={(e) => setSize(size.map((v, j) => (i === j ? e.target.value : v)))}
                  />
                </label>
              ))}
            </div>
            <small>
              {+size[0] < w || +size[1] < h
                ? 'Shrinking crops tiles at the right or bottom. You can undo before saving.'
                : 'New space uses ' + plan.tiles[0].label + '.'}
            </small>
            {error && <small role="alert">{error}</small>}
            <div className="ml-actions">
              <button className="ml-btn primary">Resize</button>
            </div>
          </form>
        </Modal>
      )}
      {tile && (
        <Modal title={tile.key ? 'Edit tile' : 'Add tile'} close={() => select(undefined)}>
          <form
            className="ep-inputs"
            onSubmit={(e) => {
              e.preventDefault()
              change(() => updateTile(plan, tile.key || undefined, tile.label, tile.color))
            }}
          >
            <label>
              Tile name
              <input
                autoFocus
                maxLength={48}
                value={tile.label}
                onChange={(e) => select({ ...tile, label: e.target.value })}
              />
            </label>
            <label>
              Tile color
              <input
                type="color"
                value={tile.color}
                onChange={(e) => select({ ...tile, color: e.target.value })}
              />
            </label>
            {tile.key && plan.value.some((s) => s.includes(tile.key)) && (
              <small>Paint over all uses of this tile to remove it.</small>
            )}
            {error && <small role="alert">{error}</small>}
            <div className="ml-actions">
              {tile.key && plan.tiles.length > 1 && !plan.value.some((s) => s.includes(tile.key)) && (
                <button
                  className="ml-link"
                  type="button"
                  onClick={() =>
                    change(() => planned({ ...plan, tiles: plan.tiles.filter((t) => t.key !== tile.key) }))
                  }
                >
                  Remove tile
                </button>
              )}
              <button className="ml-btn primary" disabled={!tile.label.trim()}>
                Use tile
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
export function ConfigurePlan({ plan, update }: { plan: GameSystem; update: Done }) {
  if (plan.kind === 'grid') return <GridSetup plan={plan} update={update} />
  return (
    <>
      {(plan.kind === 'behavior' || plan.kind === 'scene' || plan.kind === 'stage') && (
        <NamesSetup plan={plan} update={update} />
      )}
      {plan.kind !== 'scene' && plan.kind !== 'stage' && <FieldsSetup plan={plan} update={update} />}
    </>
  )
}
