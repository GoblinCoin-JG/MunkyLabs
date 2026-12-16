import { useState, useEffect, useRef } from 'react'
import { CheckCircle2, CircleAlert, Download, LoaderCircle, NotebookPen, RotateCcw } from 'lucide-react'
import type { Project } from '../types'
import { Modal } from '../ui'
import { mission } from '../director/types'
import { currentGame, download } from '../model'
import { usePreviews } from '../custom/previews'
import { playerLook } from '../engine/presentation'
import { linkedChecks } from '../book/results'
import { runSuite, type SuiteResult } from '../checks/Suite'
import { runCheck } from '../checks/run'
import { actual, expected } from '../checks/model'
import { collect } from './WorkInProgress'
import { playableHTML } from './History'
import './exportCheck.css'

type Props = {
  project: Project
  close: () => void
  back: () => void
  progress: () => void
  setup: () => void
  inspect: (id: string) => void
}

type Item = { name: string; details: string; problem?: boolean }
type Report = { title: string; html: string; results: Item[]; playtests?: SuiteResult }
const phases = [
  'Building the offline player',
  'Checking title artwork',
  'Testing startup',
  'Replaying saved checks',
]
function Review({ project, back, close, progress, setup, inspect, again }: Props & { again: () => void }) {
  const [source] = useState(project)
  const game = currentGame(source)
  const title = game?.title || source.game.title
  const look = playerLook(source)
  const checks = source.playtests?.filter((c) => c.gameId === game?.id) || []
  const linked = linkedChecks(source)
  const [phase, move] = useState(0)
  const [log, set] = useState<Report>({ title, html: '', results: [] })
  const [ready, done] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const jobsForProject = usePreviews()
  const [pending] = useState(() =>
    collect(source, jobsForProject).filter((i) => i.target.kind === 'game' || i.target.kind === 'data'),
  )
  const passed = log.playtests?.rows.filter((row) => row.runs[0]?.pass).length || 0
  const problems =
    log.results.filter((row) => row.problem).length +
    (log.playtests?.rows.filter((row) => row.runs[0] && !row.runs[0].pass).length || 0)
  const stale = project !== source
  useEffect(() => {
    const stop = new AbortController()
    const { signal } = stop
    const report: Report = { title, html: '', results: [] }
    function sync() {
      if (!signal.aborted) set({ ...report, results: [...report.results] })
    }
    async function check(name: string, run: () => Promise<string>) {
      signal.throwIfAborted()
      try {
        const details = await run()
        report.results.push({ name, details })
      } catch (e) {
        signal.throwIfAborted()
        report.results.push({ name, details: (e as Error).message.slice(0, 500), problem: true })
      }
      signal.throwIfAborted()
      sync()
      return !report.results.at(-1)?.problem
    }
    void (async () => {
      await check('Offline HTML', async () => {
        report.html = await playableHTML(source)
        const size = (new Blob([report.html]).size / 1048576).toFixed(1)
        const count = [...(game?.assets || []), ...(game?.models || []), ...(game?.sounds || [])].length
        return (
          size +
          ' MiB · ' +
          (look?.launch ? 'Start screen' : 'Direct start') +
          (count ? ' · ' + count + ' embedded game ' + (count === 1 ? 'asset' : 'assets') : '')
        )
      })
      if (look?.launch && look.poster) {
        move(1)
        await check('Title artwork', async () => {
          const image = new Image()
          image.src = look.poster!
          await image.decode()
          return image.naturalWidth + ' × ' + image.naturalHeight + ' pixels'
        })
      }
      move(2)
      const playable = await check('Startup', async () => {
        if (!game) {
          const { mountGame } = await import('../engine')
          signal.throwIfAborted()
          const player = mountGame(canvas.current!, {
            ...source.game,
            waypoints: mission(source.beats, source.game),
          })
          try {
            player.reset()
            return 'The built-in player opened and restarted.'
          } finally {
            player.destroy()
          }
        }
        const run = await runCheck(
          canvas.current!,
          game,
          { name: 'Startup', steps: [{ frames: 12 }], expect: { kind: 'render' } },
          signal,
        )
        if (!run.pass) throw Error(run.error || 'The game could not start.')
        return 'The first frames rendered with the saved data and artwork.'
      })
      if (game && playable && checks.length) {
        move(3)
        await runSuite(checks, [{ title, build: game }], signal, (summary) => {
          report.playtests = summary
          sync()
        })
        if (report.playtests?.error)
          report.results.push({ name: 'Playtests', details: report.playtests.error, problem: true })
      }
      signal.throwIfAborted()
      sync()
      done(true)
    })().catch((e) => {
      if (signal.aborted) return
      report.results.push({ name: 'Export check', details: e.message || 'Please try again.', problem: true })
      sync()
      done(true)
    })
    return () => stop.abort()
  }, [])
  return (
    <Modal wide title="Check saved game" close={back}>
      <div className="ec-root">
        <canvas aria-hidden ref={canvas} width={960} height={540} />
        <div className="ec-head">
          <strong>{title}</strong>
          <span role="status" className={stale || problems ? 'ec-warn' : ready ? 'ec-good' : ''}>
            {stale ? (
              'Project changed'
            ) : !ready ? (
              <>
                <LoaderCircle />
                {phases[phase]}
                {phase === 3 ? ' · ' + (log.playtests?.count || 0) + ' / ' + checks.length : ''}
              </>
            ) : problems ? (
              problems + (problems === 1 ? ' issue to review' : ' issues to review')
            ) : (
              'All checks passed'
            )}
          </span>
        </div>
        {stale && <p>These results describe an earlier version. Run again to check the current game.</p>}
        {!!pending.length && (
          <button className="ec-pending" type="button" onClick={progress}>
            <NotebookPen size={18} />
            <span>
              Only saved values go into the game. Review unfinished work in{' '}
              {pending.map((i) => i.label).join(', ')}.
            </span>
          </button>
        )}
        {log.results.map((row) => (
          <article key={row.name}>
            {row.problem ? <CircleAlert className="ec-warn" /> : <CheckCircle2 className="ec-good" />}
            <span>
              <b>{row.name}</b>
              <small>{row.details}</small>
            </span>
          </article>
        ))}
        {game && (
          <section>
            <strong>Saved playtests {log.playtests && ' · ' + passed + ' / ' + checks.length + ' passed'}</strong>
            {!checks.length ? (
              <p>There are no saved playtests for this game. Test the controls and main objective yourself.</p>
            ) : ready && !log.playtests ? (
              <p>Fix startup before running the saved checks.</p>
            ) : null}
            {log.playtests?.rows.map(({ check, runs }) => {
              const { decisions, tasks } = linked.find((r) => r.check.id === check.id) || {}
              const test = runs[0]
              const end = test?.frames.at(-1)
              const result = test?.error || (end ? actual(end.state, check.expect) : 'Waiting for replay')
              return (
                <article key={check.id}>
                  {!test ? (
                    <LoaderCircle />
                  ) : test.pass ? (
                    <CheckCircle2 className="ec-good" />
                  ) : (
                    <CircleAlert className="ec-warn" />
                  )}
                  <span>
                    <b>{check.name}</b>
                    <small>{expected(check.expect)}</small>
                    {!!decisions?.length && (
                      <small>
                        Design · {decisions.map((s) => s.title + (s.locked ? ' (locked)' : '')).join(' · ')}
                      </small>
                    )}
                    {!!tasks?.length && <small>Production · {tasks.map((t) => t.title).join(' · ')}</small>}
                    <small>{result}</small>
                  </span>
                  <button
                    className="ml-btn"
                    type="button"
                    aria-label={'Open check ' + check.name}
                    disabled={!ready || stale}
                    onClick={() => inspect(check.id)}
                  >
                    Open check
                  </button>
                </article>
              )
            })}
          </section>
        )}
        <p>
          These checks run locally. Open Player setup to try the exported file, including its controls and start
          screen.
        </p>
        <div className="ec-actions">
          <button type="button" className="ml-btn" onClick={back}>
            {ready ? 'Back to export' : 'Stop checking'}
          </button>
          <button type="button" className="ml-link" onClick={setup}>
            Player setup
          </button>
          {(ready || stale) && (
            <button className="ml-btn" type="button" onClick={again}>
              <RotateCcw />
              Run again
            </button>
          )}
          {ready && !stale && log.html && (
            <button
              type="button"
              className="ml-btn primary"
              onClick={() => {
                download(log.html, source.name + '.html', 'text/html')
                close()
              }}
            >
              <Download />
              {problems ? 'Download anyway' : 'Download HTML'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

export default function ExportCheck(props: Props) {
  const [run, start] = useState(0)
  return <Review key={run} {...props} again={() => start((x) => x + 1)} />
}
