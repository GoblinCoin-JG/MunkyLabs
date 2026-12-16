import { useState } from 'react'
import { Check, Link2 } from 'lucide-react'
import type { PanelProps, ToolBinding } from '../types'
import type { Cartridge } from '../engine/cartridge/guide'
import { currentGame } from '../model'
import { Modal } from '../ui'
import { applyTool, connectControls, resolveLinks, brokenLink, accepts } from './bindings'

type Props = Pick<PanelProps, 'project' | 'update'> & {
  tool: Cartridge
  dirty: boolean
  pending: boolean
  notify: (message: string) => void
}

export function Connections({ project, update, tool, dirty, pending, notify }: Props) {
  const game = currentGame(project)
  const links = resolveLinks(project, tool)
  const [editing, edit] = useState<ToolBinding[]>()
  const [issue, fail] = useState('')
  if (!game || (!game.controls.length && !links.length)) return null
  const matches = tool.controls.flatMap((c) => {
    const g = game.controls.find((v) => v.key === c.key)
    if (
      !g ||
      g.step !== c.step ||
      g.min !== c.min ||
      g.max !== c.max ||
      !accepts(c, g.value) ||
      editing?.some((v) => v.setting === g.key || v.control === c.key)
    )
      return []
    return [{ toolId: tool.id, gameId: game.id, control: c.key, setting: g.key }]
  })
  const broken = links.some(brokenLink)
  const changed = dirty && !broken && links.some(({ from, to }) => from && to && from.value !== to.value)
  function save() {
    if (!editing) return
    try {
      const patch = connectControls(project, tool, editing)
      update(patch, 'Updated game connections for ' + tool.title, 'Before tool connections')
      edit(undefined)
      notify(editing.length ? 'Game controls connected' : 'Controls disconnected')
    } catch (e) {
      fail((e as Error).message)
    }
  }
  function apply() {
    try {
      update(applyTool(project, tool), 'Applied ' + tool.title + ' to the game', 'Before tool adjustment')
      notify('Game settings updated')
      fail('')
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return (
    <div className="ct-links">
      <div className="ct-panelbar">
        <strong>
          <Link2 />
          {links.length ? 'Connected to ' + game.title : 'Game controls'}
        </strong>
        <button
          className="ml-btn"
          disabled={pending || dirty}
          onClick={() => {
            fail('')
            edit(links.filter((l) => !brokenLink(l)).map((l) => l.link))
          }}
        >
          {links.length ? 'Edit connections' : 'Connect controls'}
        </button>
      </div>
      {!links.length && (
        <small>Connect a tool slider to a setting in {game.title}. You decide when changes reach the game.</small>
      )}
      {broken && (
        <small role="alert">
          A linked setting is missing or outside the tool’s range. Reset any changes, then edit connections to
          remap it.
        </small>
      )}
      {links.map(
        ({ from, to }) =>
          from &&
          to && (
            <div key={from.key} className="ct-link-value">
              <span>
                {from.label} → {to.label}
              </span>{' '}
              <b>
                {to.value}
                {!broken && from.value !== to.value && ' → ' + from.value}
              </b>
            </div>
          ),
      )}
      {changed && (
        <button className="ml-btn primary" disabled={broken || pending} onClick={apply}>
          Apply to game
        </button>
      )}
      {issue && !editing && <p role="alert">{issue}</p>}
      {editing && (
        <Modal title="Connect controls" close={() => edit(undefined)}>
          <div className="ml-stack">
            <p>
              Choose which settings in {game.title} this tool can adjust. Connecting reads the current game values
              into your tool. Only Apply to game changes the game.
            </p>
            {!!matches.length && (
              <button
                className="ml-btn"
                onClick={() => {
                  fail('')
                  edit([...editing, ...matches])
                }}
              >
                Match identical controls ({matches.length})
              </button>
            )}
            {tool.controls.map((c) => (
              <label key={c.key}>
                {c.label} · {c.min} – {c.max}
                <select
                  aria-label={'Connect ' + c.label}
                  value={editing.find((b) => b.control === c.key)?.setting || ''}
                  onChange={(e) => {
                    fail('')
                    const rest = editing.filter((b) => b.control !== c.key)
                    if (e.target.value)
                      rest.push({ toolId: tool.id, control: c.key, gameId: game.id, setting: e.target.value })
                    edit(rest)
                  }}
                >
                  <option value="">Independent</option>
                  {game.controls.map((g) => (
                    <option
                      value={g.key}
                      key={g.key}
                      disabled={editing.some((b) => b.setting === g.key && b.control !== c.key)}
                    >
                      {g.label} · {g.value} ({g.min} – {g.max})
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {issue && <p role="alert">{issue}</p>}
          </div>
          <div className="ml-actions">
            <button className="ml-btn" onClick={() => edit(undefined)}>
              Cancel
            </button>
            <button className="ml-btn primary" onClick={save}>
              <Check /> Save connections
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
