import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, Play, Sparkles, Square } from 'lucide-react'
import { Modal } from '../ui'
import type { Cartridge } from '../engine/cartridge'
import { ExpectationFields } from './Actions'
import { maxTurns, perTurn } from './turn'
import { actual, actionName, expected, parseCheck, totalFrames, type Check, type Expectation } from './model'
import { freshJourney, runGuided, type Journey } from './guided'
import './guided.css'

type Props = {
  game: Cartridge
  title: string
  close: () => void
  accept: (check: Check) => void
  measurements: string[]
}
const labels: Record<Journey['phase'], string> = {
  starting: 'Starting the player…',
  thinking: 'Codex is choosing inputs…',
  playing: 'Playing inputs…',
  met: 'Goal reached',
  finished: 'Game ended before the goal',
  limit: 'Playtest limit reached',
  blocked: 'Codex found no next move',
  stopped: 'Playtest stopped',
  failed: 'Playtest interrupted',
}

export function GuidedPlay({ game, title, close, accept, measurements }: Props) {
  const [expect, setGoal] = useState<Expectation>({ kind: 'win' })
  const [instructions, write] = useState('')
  const [limit, cap] = useState(3)
  const [share, allow] = useState(false)
  const [record, set] = useState<Journey>()
  const [frame, seek] = useState(0)
  const session = useRef<AbortController | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const feed = useRef<HTMLDivElement>(null)
  const task = parseCheck({ name: 'Playtest', expect, steps: [{ frames: 1 }] })
  const busy = !!record && ['starting', 'thinking', 'playing'].includes(record.phase)
  const focus = record?.frames[frame]
  const goal = instructions.trim() || expected(expect)
  useEffect(
    () => () => {
      const ctrl = session.current
      session.current = null
      ctrl?.abort()
    },
    [],
  )
  useEffect(() => {
    if (record && feed.current) feed.current.scrollTop = feed.current.scrollHeight
  }, [record])
  function start() {
    if (!task || !canvas.current || session.current) return
    const ctrl = new AbortController()
    session.current = ctrl
    set(freshJourney())
    seek(0)
    void runGuided(canvas.current, game, { goal, limit, expect: task.expect }, share, ctrl.signal, (log) => {
      if (session.current !== ctrl) return
      set(log)
      seek(Math.max(0, log.frames.length - 1))
    }).finally(() => {
      if (session.current === ctrl) session.current = null
    })
  }
  function leave() {
    if (busy) session.current?.abort()
    else close()
  }
  function row(i: number) {
    if (!record) return null
    const item = record.frames[i]
    return (
      <button key={i} type="button" aria-pressed={frame === i} disabled={busy} onClick={() => seek(i)}>
        <span>{i ? i + '. ' + actionName(record.steps[i - 1]) : 'Opening frame'}</span>
        <small>
          {item.state.score}
          {item.state.goal ? ' / ' + item.state.goal : ''}
        </small>
      </button>
    )
  }
  return (
    <Modal wide title="Play with Codex" close={leave}>
      <div className="pc-root gp-root">
        <div className="pc-line gp-header">
          <b>
            {title} · {game.title}
          </b>
          {record && (
            <span role="status" className={record.phase === 'met' ? 'gp-met' : ''}>
              {record.phase === 'met' && <CheckCircle2 />}
              {labels[record.phase]}
            </span>
          )}
        </div>
        {!record && (
          <div className="gp-setup">
            <div className="pc-actions">
              <ExpectationFields
                objective
                expect={expect}
                change={(patch) => patch.expect && setGoal(patch.expect)}
                behaviors={game.systems?.filter((s) => s.kind === 'behavior') || []}
                measurements={measurements}
              />
              <label>
                Play instructions (optional)
                <textarea
                  value={instructions}
                  onChange={(e) => write(e.target.value)}
                  rows={3}
                  maxLength={600}
                  placeholder="Try the river route. Follow the hint after each move."
                />
              </label>
              <label>
                Request limit
                <select value={limit} onChange={(e) => cap(Number(e.target.value))}>
                  {Array.from({ length: maxTurns }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {i + 1} {i ? 'requests' : 'request'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="gp-share">
              <b>
                <Sparkles /> What Codex can see
              </b>
              <p>
                Each request shares your goal, instructions, inputs and the game’s reported score, target, win,
                hints, measurements and active behavior states. Source files and saves stay local.
              </p>
              <label>
                <input type="checkbox" checked={share} onChange={(e) => allow(e.target.checked)} />
                Share the current frame each turn
              </label>
              <small>
                {share
                  ? 'This includes visible text and art in one 480 × 270 image per request.'
                  : 'Screenshots stay here. Turn this on for visual puzzles or precise taps.'}
              </small>
            </div>
          </div>
        )}
        {!record && (
          <p>
            The game pauses while Codex decides. Each request can play up to {perTurn} actions. The run ends at
            your goal, a win, the request limit or 30 seconds of game time. Each request uses your connected
            account.
          </p>
        )}
        {record && (
          <div className="pc-line gp-stats">
            <b>{expected(expect, game)}</b>
            <span>
              {record.round} / {limit} requests
            </span>
            <span>{(totalFrames(record.steps) / 60).toFixed(2)} s of play</span>
            <span>{share ? 'Frame sharing on' : 'No images sent'}</span>
          </div>
        )}
        <div className="gp-review" hidden={!record}>
          <div className="gp-screen">
            <div>
              <canvas ref={canvas} width={960} height={540} aria-label="Guided playtest" />
              {focus?.image && <img src={focus.image} alt={frame ? 'After action ' + frame : 'Opening frame'} />}
            </div>
            {focus && <p>{actual(focus.state, expect, game)}</p>}
            {record && record.steps.length > 0 && (
              <label>
                Frame after action {frame} of {record.steps.length}
                <input
                  type="range"
                  min={0}
                  max={record.steps.length}
                  value={frame}
                  disabled={busy}
                  onChange={(e) => seek(Number(e.target.value))}
                />
              </label>
            )}
          </div>
          <div className="gp-log" ref={feed} aria-label="Playtest inputs">
            {record && record.frames.length > 0 && row(0)}
            {record?.notes.map((n) => (
              <div key={n.round}>
                <b>Turn {n.round}</b>
                <p>{n.note}</p>
                {Array.from({ length: n.end - n.start }, (_, i) => row(n.start + i + 1))}
              </div>
            ))}
            {busy && record?.phase === 'thinking' && <small>Waiting for turn {record.round}…</small>}
          </div>
        </div>
        {record?.error && <p role="alert">{record.error}</p>}
        {record && !busy && (
          <small>
            {record.steps.length
              ? 'Use the completed actions as a new check to replay and edit them. Save it when you’re ready.'
              : 'No inputs were recorded. Try a different goal or instructions.'}
          </small>
        )}
        <div className="pc-line gp-buttons">
          {busy ? (
            <button className="ml-btn" onClick={leave}>
              <Square />
              Stop playtest
            </button>
          ) : (
            <>
              <button className="ml-btn" onClick={close}>
                <ArrowLeft />
                Back to checks
              </button>
              {record ? (
                <>
                  <button
                    className="ml-btn"
                    onClick={() => {
                      set(undefined)
                      allow(false)
                    }}
                  >
                    New playtest
                  </button>
                  {!!record.steps.length && task && (
                    <button
                      className="ml-btn primary"
                      onClick={() =>
                        accept({
                          name: goal.replace(/\s+/g, ' ').slice(0, 90).trim(),
                          steps: record.steps,
                          expect: task.expect,
                        })
                      }
                    >
                      Use as check
                    </button>
                  )}
                </>
              ) : (
                <button className="ml-btn primary" disabled={!task} onClick={start}>
                  <Play />
                  Start playtest
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}
