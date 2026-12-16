import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, Check, Lightbulb, Pin, Sparkles } from 'lucide-react'
import { suggestIdeas } from '../ai'
import { sourceContext } from '../custom/context'
import { usePreviews } from '../custom/previews'
import { Modal } from '../ui'
import { applyPlan } from '../model'
import type { PanelProps } from '../types'
import { systemNames, type Build } from './systems'
import { ideaBrief, localIdeas, type ToolIdea } from './ideas'
import './ideas.css'

type Props = Pick<PanelProps, 'project' | 'update'> & {
  game: Build
  connected: boolean
  connect: () => void
  prepare: (idea: ToolIdea, brief: string) => void
}
type SetName = 'local' | 'codex'
export function Ideas(props: Props) {
  const [visible, show] = useState(false)
  const [focus, write] = useState('')
  const [response, set] = useState<ToolIdea[]>()
  const [selected, select] = useState(0)
  const [source, choose] = useState<SetName>('local')
  const [problem, warn] = useState('')
  const [pending, wait] = useState(false)
  const request = useRef<AbortController | undefined>(undefined)
  const { game, project, update, prepare, connected, connect } = props
  const local = useMemo(() => localIdeas(game), [game])
  const list = source === 'codex' && response ? response : local
  const idea = list[selected] || list[0]
  const job = usePreviews().find(
    (row) => row.projectId === project.id && row.toolId === (idea?.type === 'tool' ? 'new-tool' : undefined),
  )
  useEffect(() => () => request.current?.abort(), [])
  function stop() {
    request.current?.abort()
    request.current = undefined
    wait(false)
  }
  function close() {
    stop()
    show(false)
  }
  async function ask() {
    if (!connected) {
      close()
      connect()
      return
    }
    if (pending) return
    const task = new AbortController()
    request.current = task
    wait(true)
    warn('')
    try {
      const data = await suggestIdeas(game, sourceContext(project), focus, task.signal)
      if (task.signal.aborted) return
      set(data)
      select(0)
      choose('codex')
    } catch (e) {
      if (!task.signal.aborted) warn((e as Error).message)
    } finally {
      if (request.current === task) {
        request.current = undefined
        wait(false)
      }
    }
  }
  if (!idea) return null
  const label = (row: ToolIdea) =>
    row.type === 'tool'
      ? 'Visual tool'
      : row.kind === 'fields'
        ? 'Rules editor'
        : 'New ' + systemNames[row.kind].toLowerCase()
  const title = (key: string) => game.systems?.find((s) => s.key === key)?.title || key
  const action = ideaBrief(idea)
  const reference =
    idea.type === 'tool'
      ? 'Edits ' +
        title(idea.system) +
        (idea.inputs?.length ? ' · Reads ' + idea.inputs.map(title).join(', ') : '')
      : 'Adds an editor to ' + game.title
  const text = reference + '\n\n' + action
  const pinned = project.cards.some(
    (c) => c.toolIdea?.game === game.id && c.title === idea.title && c.text === text,
  )
  return (
    <>
      <button className="ws-btn" onClick={() => show(true)}>
        <Lightbulb />
        Find tool ideas
      </button>
      {visible &&
        createPortal(
          <Modal title="Find tool ideas" close={close} wide>
            <div className="wi-panel">
              <p>
                Choose a decision to explore in <strong>{game.title}</strong>. You can save an idea to the canvas
                or open its brief before generating anything.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void ask()
                }}
              >
                <label htmlFor="wi-focus">What do you want to measure or change?</label>
                <div>
                  <input
                    id="wi-focus"
                    placeholder="How quickly can I earn an upgrade?"
                    disabled={pending}
                    value={focus}
                    onChange={(e) => write(e.target.value)}
                    maxLength={1200}
                  />
                  {pending ? (
                    <button className="ml-btn" type="button" onClick={stop}>
                      Stop analysis
                    </button>
                  ) : (
                    <button className="ml-btn" type="submit">
                      <Sparkles />
                      {connected ? 'Ask Codex for ideas' : 'Connect Codex'}
                    </button>
                  )}
                </div>
                <small>
                  {pending
                    ? 'Reading game mechanics…'
                    : connected
                      ? 'One request shares the game source, editable values and project brief. Your local media stays here.'
                      : 'The suggestions below use this game’s data and work offline.'}
                </small>
              </form>
              {problem && <p role="alert">{problem}</p>}
              <section className="wi-compare">
                <div>
                  {response ? (
                    <div className="wi-select">
                      {(['local', 'codex'] as const).map((s) => (
                        <button
                          key={s}
                          aria-pressed={s === source}
                          onClick={() => {
                            select(0)
                            choose(s)
                          }}
                        >
                          {s === 'local' ? 'Local ideas' : 'Codex ideas'}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <h3>From this game</h3>
                  )}
                  <div className="wi-list" role="group" aria-label="Tool ideas">
                    {list.map((row, i) => (
                      <button key={source + i} aria-pressed={idea === row} onClick={() => select(i)}>
                        <small>{label(row)}</small>
                        <strong>{row.title}</strong>
                      </button>
                    ))}
                  </div>
                </div>
                <article aria-live="polite">
                  <small>{reference}</small>
                  <h3>{idea.title}</h3>
                  <p>{idea.purpose}</p>
                  <details>
                    <summary>Read brief</summary>
                    <p>{action}</p>
                  </details>
                  {job && (
                    <small>
                      Review the existing {idea.type === 'tool' ? 'tool' : 'game'} preview first. Save this idea to
                      the canvas to keep it.
                    </small>
                  )}
                  <footer>
                    <button
                      className="ml-btn"
                      disabled={pinned}
                      onClick={() => {
                        const { patch } = applyPlan(project, [{ type: 'note', title: idea.title, text }])
                        const card = patch.cards!.at(-1)!
                        card.toolIdea =
                          idea.type === 'tool'
                            ? { game: game.id, system: idea.system, inputs: idea.inputs }
                            : { game: game.id }
                        update(patch, 'Saved tool idea · ' + idea.title)
                      }}
                    >
                      {pinned ? <Check /> : <Pin />}
                      {pinned ? 'On canvas' : 'Save idea to canvas'}
                    </button>
                    <button
                      className="ml-btn primary"
                      onClick={() => {
                        close()
                        prepare(idea, job ? '' : action)
                      }}
                    >
                      <ArrowUpRight />
                      {job
                        ? 'Review existing preview'
                        : idea.type === 'tool'
                          ? 'Open tool brief'
                          : 'Open game brief'}
                    </button>
                  </footer>
                </article>
              </section>
            </div>
          </Modal>,
          document.querySelector<HTMLElement>('.stage') || document.body,
        )}
    </>
  )
}
