import { useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  ListChecks,
  MessagesSquare,
  Pencil,
  Play,
  Plus,
  SlidersHorizontal,
} from 'lucide-react'
import { Signature } from '../art/Signature'
import type { PanelProps, Project } from '../types'
import { currentGame, download, uid } from '../model'
import {
  actions,
  buildFor,
  buildName,
  delivery,
  eligible,
  entryLimit,
  featureFor,
  status,
  steps,
  taskBrief,
  threadLimit,
  verification,
} from './model'
import type { Action, Build, Entry, Feature, Thread } from './model'
import './review.css'

type Props = PanelProps & { pending: boolean; prepare: (prompt: string) => void }
const tabs = [
  ['home', 'Overview'],
  ['guide', 'Feature guide'],
  ['feedback', 'Feedback'],
  ['queue', 'Codex queue'],
]
const when = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const latest = (t: Thread) => t.history.at(-1)?.at ?? t.at
const summary = (t: Thread) => (t.body.length > 140 ? t.body.slice(0, 137) + '…' : t.body)
function Badge({ thread: t }: { thread: Thread }) {
  return (
    <span className="rv-badge" data-status={status(t)}>
      {status(t)}
    </span>
  )
}

function EditFeature({
  feature,
  save,
  cancel,
}: {
  feature?: Feature
  save: (f: Feature) => void
  cancel: () => void
}) {
  const [title, name] = useState(feature?.title || '')
  const [intent, describe] = useState(feature?.intent || '')
  const [checks, test] = useState(feature?.checks || '')
  return (
    <form
      className="rv-box"
      onSubmit={(e) => {
        e.preventDefault()
        if (title.trim() && intent.trim() && checks.trim())
          save({ id: feature?.id || uid(), title: title.trim(), intent: intent.trim(), checks: checks.trim() })
      }}
    >
      <h2>{feature ? 'Edit feature guide' : 'Define a feature'}</h2>
      <p>Focus on one action the player takes. Existing requests keep their original guide and checks.</p>
      <label>
        Feature name
        <input
          required
          maxLength={120}
          value={title}
          onChange={(e) => name(e.target.value)}
          placeholder="What does the player do?"
        />
      </label>
      <label>
        Design intent
        <textarea
          required
          maxLength={1600}
          rows={3}
          value={intent}
          onChange={(e) => describe(e.target.value)}
          placeholder="How should it feel or work?"
        />
      </label>
      <label>
        Playtest steps · one per line
        <textarea
          required
          maxLength={1600}
          rows={5}
          value={checks}
          onChange={(e) => test(e.target.value)}
          placeholder="Include the expected result."
        />
      </label>
      <div className="rv-row">
        <button className="ml-btn primary" disabled={!title.trim() || !intent.trim() || !checks.trim()}>
          Save feature
        </button>
        <button className="ml-btn" type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function Context({ build }: { build: Build }) {
  return (
    <div className="rv-context">
      <strong title={build.key}>{buildName(build)}</strong>
      {build.detail && <p>{build.detail}</p>}
      <small>{build.source}</small>
    </div>
  )
}
function Post({
  feature,
  build,
  save,
  cancel,
}: {
  feature: Feature
  build: Build
  save: (body: string) => void
  cancel: () => void
}) {
  const [body, write] = useState('')
  return (
    <form
      className="rv-box"
      onSubmit={(e) => {
        e.preventDefault()
        if (body.trim()) save(body.trim())
      }}
    >
      <div className="rv-kicker">New feedback</div>
      <h2>{feature.title}</h2>
      <Context build={build} />
      <label>
        Feedback
        <textarea
          autoFocus
          required
          maxLength={3000}
          rows={5}
          value={body}
          onChange={(e) => write(e.target.value)}
          placeholder="What happened? What would you like to change?"
        />
      </label>
      <p>The request stays in this project. Nothing is sent to Codex.</p>
      <div className="rv-row">
        <button className="ml-btn primary" disabled={!body.trim()}>
          Save feedback
        </button>
        <button className="ml-btn" type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function Queue({
  project: p,
  threads,
  go,
  change,
  pending,
  prepare,
}: {
  project: Project
  threads: Thread[]
  go: (route: string) => void
  change: (ids: string[], kind: Action) => void
  pending: boolean
  prepare: Props['prepare']
}) {
  const [ids, select] = useState<string[]>([])
  const [copied, notify] = useState('')
  const choices = threads.filter(eligible)
  const batch = choices.filter((t) => ids.includes(t.id))
  const brief = taskBrief(p, ids)
  const ref = useRef<HTMLTextAreaElement>(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(brief)
      notify('Brief copied.')
    } catch {
      ref.current?.select()
      notify('Copy the selected text or download the brief.')
    }
  }
  const limit = p.concept ? 5900 : 6000
  return (
    <>
      <section className="rv-box">
        <h2>Choose requests</h2>
        <p>Select the work to include in this brief. Copying or marking progress never starts a Codex run.</p>
        {!choices.length && (
          <div className="rv-row">
            <span>No requests awaiting development.</span>
            <button className="ml-btn" onClick={() => go('feedback')}>
              View feedback
            </button>
          </div>
        )}
        {choices.map((t) => (
          <div key={t.id} className="rv-choice">
            <label className="rv-check">
              <input
                type="checkbox"
                checked={ids.includes(t.id)}
                onChange={(e) => {
                  select(e.target.checked ? [...ids, t.id] : ids.filter((id) => id !== t.id))
                  notify('')
                }}
              />
              <span>
                {summary(t)}
                <small>
                  {t.feature.title} · {when(latest(t))}
                </small>
              </span>
            </label>
            <Badge thread={t} />
            <button className="rv-link" onClick={() => go('thread/' + t.id)}>
              Open
              <ChevronRight />
            </button>
          </div>
        ))}
      </section>
      {!!brief && (
        <section className="rv-box">
          <div className="rv-head">
            <h2>Task brief</h2>
            <span className="rv-badge">{ids.length} selected</span>
          </div>
          <textarea readOnly rows={11} ref={ref} aria-label="Task brief" value={brief} />
          <div className="rv-row">
            <button className="ml-btn primary" onClick={copy}>
              <Copy />
              Copy brief
            </button>
            <button className="ml-btn" onClick={() => download(brief, 'munkylabs-requests.txt', 'text/plain')}>
              <Download />
              Download brief
            </button>
            {batch.some((t) => status(t) !== 'In progress') &&
              batch.every((t) => t.history.length < entryLimit) && (
                <button
                  className="ml-btn"
                  onClick={() => {
                    change(ids, 'start')
                    notify('Work marked in progress.')
                  }}
                >
                  Mark in progress
                </button>
              )}
          </div>
          {copied && <div role="status">{copied}</div>}
          {(p.concept || currentGame(p)) && !pending && brief.length <= limit && (
            <div className="rv-note">
              <p>You can also open this brief in the game editor. Review it there before requesting a preview.</p>
              <button className="rv-link" onClick={() => prepare(brief)}>
                Prepare game edit
                <ArrowRight />
              </button>
            </div>
          )}
          <p>After making changes, open the request and record a response for review.</p>
        </section>
      )}
    </>
  )
}

export default function Overview({ project: p, update, navigate, jump, pending, prepare }: Props) {
  const route = jump?.id || 'home'
  const scroller = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    scroller.current?.scrollTo(0, 0)
  }, [route])
  const go = (path: string) => navigate('overview', undefined, path)
  const threads = [...(p.feedback || [])].sort((a, b) => latest(b) - latest(a))
  const open = threads.filter((t) => status(t) !== 'Resolved')
  const ready = open.filter((t) => status(t) === 'Ready for review')
  const next = ready[0] || open[0]
  const feature = featureFor(p)
  const goal = feature && [feature.title, feature.intent, 'Acceptance checks', feature.checks].join('\n')
  const build = buildFor(p)
  const target = threads.find((t) => route === 'thread/' + t.id)
  const tab = target || route === 'new' ? 'feedback' : route === 'edit' ? 'guide' : route
  const boost = feature?.id === 'flight-boost' && !p.concept && !currentGame(p) && p.game.kind === 'flight3d'
  const editor = boost && p.tools.find((t) => t.keys.includes('boost'))
  const tool = editor && (
    <button className="ml-btn" onClick={() => navigate('tools', editor.id)}>
      <SlidersHorizontal />
      {editor.title}
    </button>
  )
  const play = !p.concept && (
    <button className="ml-btn primary" onClick={() => navigate('play')}>
      <Play />
      Play current build
    </button>
  )
  const add =
    threads.length < threadLimit ? (
      <button className="ml-btn primary" onClick={() => go(feature ? 'new' : 'edit')}>
        <Plus />
        {feature ? 'Leave feedback' : 'Define a feature'}
      </button>
    ) : (
      <p>Feedback is full. Export a backup before continuing.</p>
    )

  function append(ids: string[], kind: Action, body = '', verify?: string) {
    const entry: Entry = { kind, body, verify, build, at: Date.now() }
    const feedback = p.feedback!.map((t) => {
      if (
        !ids.includes(t.id) ||
        t.history.length >= entryLimit ||
        (kind === 'start' && status(t) === 'In progress')
      )
        return t
      return { ...t, history: [...t.history, entry] }
    })
    update({ feedback }, '')
  }
  function post(body: string) {
    if (!feature || threads.length >= threadLimit) return
    const t: Thread = { id: uid(), feature, build, at: Date.now(), body, history: [] }
    update({ reviewFeature: feature, feedback: [t, ...(p.feedback || [])] }, '')
    go('thread/' + t.id)
  }
  function threadLink(t: Thread) {
    return (
      <button key={t.id} className="rv-thread" onClick={() => go('thread/' + t.id)}>
        <span>
          <strong>{summary(t)}</strong>
          <small>
            {t.feature.title} · {when(latest(t))}
          </small>
        </span>
        <Badge thread={t} />
        <ChevronRight />
      </button>
    )
  }
  const checks = feature && (
    <section className="rv-box">
      <h3>
        <ListChecks />
        {p.concept ? 'First acceptance checks' : 'What to test next'}
      </h3>
      <ol>
        {steps(feature.checks).map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      {tool}
    </section>
  )
  const focus = feature && (
    <button className="rv-focus" onClick={() => go('guide')}>
      <BookOpen />
      <span>
        <small>Featured mechanic</small>
        <strong>{feature.title}</strong>
      </span>
      <ArrowRight />
    </button>
  )
  return (
    <div className="rv" ref={scroller}>
      <div className="rv-wrap">
        <div className="rv-tabs" role="group" aria-label="Feature review">
          {tabs.map(([path, label]) => (
            <button key={path} aria-pressed={tab === path} onClick={() => go(path)}>
              {label}
              {path === 'feedback' && !!open.length && <b>{open.length}</b>}
            </button>
          ))}
        </div>
        {route === 'home' ? (
          <>
            <section className="rv-hero">
              <Signature name={p.name} cover={p.theme === 'scene' ? undefined : p.cover} identity={p} />
              <div className="rv-kicker">
                {p.concept ? 'Before the first build' : 'Current build · ' + buildName(build)}
              </div>
              <h2>{p.name}</h2>
              <p>
                {p.concept
                  ? p.description ||
                    feature?.intent ||
                    'Choose the first action your player should be able to take.'
                  : currentGame(p)?.description || p.description || build.detail}
              </p>
              <div className="rv-row">
                {play || (
                  <button className="ml-btn" onClick={() => (goal && !pending ? prepare(goal) : navigate('play'))}>
                    <Play />
                    Prepare prototype
                  </button>
                )}
                {add}
              </div>
            </section>
            {focus}
            <div className="rv-columns">
              <div className="rv-stack">
                <section className="rv-box">
                  <h3>
                    <MessagesSquare />
                    {ready.length ? 'Ready for review' : 'Feedback'}
                  </h3>
                  {next ? (
                    <>
                      {threadLink(next)}
                      <button className="rv-link" onClick={() => go('feedback')}>
                        All feedback
                        <ArrowRight />
                      </button>
                    </>
                  ) : (
                    <p>
                      {threads.length
                        ? 'All requests are resolved.'
                        : 'Leave a note about this feature to start a review thread.'}
                    </p>
                  )}
                </section>
                <section className="rv-box">
                  <h3>
                    <ClipboardCheck />
                    {p.concept ? 'First goal' : 'Current game'}
                  </h3>
                  <p>
                    {p.concept
                      ? feature?.intent || 'Define a feature to give your first playtest a goal.'
                      : build.detail}
                  </p>
                  {p.log[0] && <small>Latest project change · {p.log[0].reason}</small>}
                  {feature && (
                    <button className="rv-link" onClick={() => go('guide')}>
                      Open feature guide
                      <ArrowRight />
                    </button>
                  )}
                </section>
              </div>
              {checks}
            </div>
          </>
        ) : route === 'edit' || (route === 'guide' && !feature) ? (
          <EditFeature
            feature={feature}
            save={(f) => {
              update({ reviewFeature: f }, '')
              go('guide')
            }}
            cancel={() => go(feature ? 'guide' : 'home')}
          />
        ) : route === 'guide' && feature ? (
          <>
            <section className="rv-box">
              <div className="rv-head">
                <div className="rv-kicker">Feature guide</div>
                <button className="rv-link" onClick={() => go('edit')}>
                  <Pencil />
                  Edit guide
                </button>
              </div>
              <h2>{feature.title}</h2>
              <p>{feature.intent}</p>
              {boost && (
                <p>
                  Hold Space during flight to accelerate and widen the camera view. Release it to ease back to
                  cruising speed.
                </p>
              )}
              <div className="rv-row">
                {add}
                {play}
              </div>
            </section>
            <div className="rv-columns">
              <div className="rv-stack">
                <section className="rv-box">
                  <h3>{p.concept ? 'Planning' : 'Current build'}</h3>
                  <Context build={build} />
                </section>
                <section className="rv-box">
                  <h3>Related feedback</h3>
                  {threads.length ? threads.slice(0, 3).map(threadLink) : <p>No feedback yet.</p>}
                  {threads.length > 3 && (
                    <button className="rv-link" onClick={() => go('feedback')}>
                      All feedback
                      <ArrowRight />
                    </button>
                  )}
                </section>
              </div>
              {checks}
            </div>
          </>
        ) : route === 'new' && feature ? (
          <Post feature={feature} build={build} cancel={() => go('guide')} save={post} />
        ) : route === 'queue' ? (
          <Queue project={p} threads={threads} go={go} change={append} pending={pending} prepare={prepare} />
        ) : target ? (
          <Discussion
            key={target.id + ':' + build.key}
            thread={target}
            build={build}
            go={go}
            add={(kind, body, verify) => append([target.id], kind, body, verify)}
            play={play}
            tool={tool}
          />
        ) : (
          <section className="rv-box">
            <div className="rv-head">
              <h2>Feedback inbox</h2>
              {add}
            </div>
            {open.length ? open.map(threadLink) : <p>No open requests.</p>}
            {threads.length > open.length && (
              <>
                <h3>Resolved</h3>
                {threads.filter((t) => status(t) === 'Resolved').map(threadLink)}
              </>
            )}
          </section>
        )}
      </div>
    </div>
  )
}

function Discussion({
  thread: t,
  build,
  go,
  add,
  play,
  tool,
}: {
  thread: Thread
  build: Build
  go: (path: string) => void
  add: (kind: Action, body?: string, verify?: string) => void
  play: React.ReactNode
  tool: React.ReactNode
}) {
  const state = status(t)
  const delivered = delivery(t)
  const ready = state === 'Ready for review'
  const resolved = state === 'Resolved'
  const [response, edit] = useState(false)
  const [message, write] = useState('')
  const [instructions, verify] = useState(verification(t))
  const [done, mark] = useState<number[]>([])
  const checks = steps(verification(t))
  const lastTest = [...t.history]
    .reverse()
    .find((e) => e.kind === 'pass' || e.kind === 'fail' || e.kind === 'deliver')
  const changed = delivered && delivered.build.key !== build.key
  const full = t.history.length >= entryLimit
  const composer = useRef<HTMLTextAreaElement>(null)
  const verificationPanel = useRef<HTMLElement>(null)
  function focusResponse() {
    edit(true)
    requestAnimationFrame(() => composer.current?.focus())
  }
  function submit(kind: Action) {
    add(kind, message.trim(), kind === 'deliver' ? instructions.trim() : undefined)
    edit(false)
    write('')
    mark([])
    if (kind === 'deliver')
      requestAnimationFrame(() => verificationPanel.current?.scrollIntoView({ block: 'start' }))
  }
  return (
    <>
      <div className="rv-head">
        <button className="rv-link" onClick={() => go('feedback')}>
          All feedback
        </button>
        <button className="rv-link" onClick={() => go('guide')}>
          Feature guide
          <ArrowRight />
        </button>
      </div>
      <section className="rv-box">
        <div className="rv-head">
          <div className="rv-kicker">
            {t.feature.title} · Request {t.id.slice(0, 8)}
          </div>
          <Badge thread={t} />
        </div>
        <h2 className="rv-report">{t.body}</h2>
        <small>
          Reported {when(t.at)} · {buildName(t.build)}
        </small>
        <details>
          <summary>Original feature and acceptance checks</summary>
          <p>{t.feature.intent}</p>
          <ol>
            {steps(t.feature.checks).map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </details>
        {!full && eligible(t) && (
          <div className="rv-row">
            <button className="ml-btn primary" onClick={() => go('queue')}>
              Open Codex queue
              <ArrowRight />
            </button>
            {state === 'New' && (
              <button className="ml-btn" onClick={() => add('acknowledge')}>
                Acknowledge
              </button>
            )}
            <button className="ml-btn" onClick={focusResponse}>
              Review a response
            </button>
            {tool}
          </div>
        )}
      </section>
      <section className="rv-box" ref={verificationPanel}>
        <h3>{delivered ? 'Review changes' : 'Build comparison'}</h3>
        <div className="rv-compare">
          <div>
            <small>When reported</small>
            <Context build={t.build} />
          </div>
          {delivered && (
            <div>
              <small>When answered</small>
              <Context build={delivered.build} />
            </div>
          )}
          {(!delivered || changed) && (
            <div>
              <small>Current project</small>
              <Context build={build} />
            </div>
          )}
        </div>
        {changed ? (
          <p className="rv-warning">
            The game changed after the response. Playtest the current build again before deciding.
          </p>
        ) : t.build.key === build.key && build.key !== 'concept' ? (
          <small>No change detected in the playable source or settings since the report.</small>
        ) : null}
        {ready && delivered && (
          <>
            <div className="rv-note">
              <strong>Recorded response</strong>
              <p>{delivered.body}</p>
            </div>
            <h3>
              <ListChecks />
              Verify the change
            </h3>
            {checks.map((s, i) => (
              <label className="rv-check" key={i}>
                <input
                  type="checkbox"
                  disabled={!play || full}
                  checked={done.includes(i)}
                  onChange={(e) => mark(e.target.checked ? [...done, i] : done.filter((n) => n !== i))}
                />
                {s}
              </label>
            ))}
            {play ? (
              <div className="rv-row">
                {play}
                <button
                  className="ml-btn"
                  disabled={full || done.length !== checks.length}
                  onClick={() => add('pass', 'All ' + checks.length + ' manual checks passed.')}
                >
                  <Check />
                  Record pass
                </button>
                <button
                  className="ml-btn"
                  disabled={full}
                  onClick={() =>
                    add(
                      'fail',
                      'Manual verification failed. Checked ' + done.length + ' of ' + checks.length + ' steps.',
                    )
                  }
                >
                  Record failure
                </button>
              </div>
            ) : (
              <p>This is a design review. Playtesting becomes available after the first build.</p>
            )}
            {lastTest && lastTest.kind !== 'deliver' && (
              <strong role="status">
                {actions[lastTest.kind]} · {lastTest.build.key === build.key ? 'Current build' : 'Earlier build'}
              </strong>
            )}
          </>
        )}
      </section>
      <section className="rv-box">
        <h3>
          <MessagesSquare />
          Discussion
        </h3>
        {!t.history.length && (
          <p>
            The original report is saved. Add a reply here or record the developer’s response after making a
            change.
          </p>
        )}
        {t.history.map((e, i) => (
          <div className="rv-entry" key={i}>
            <strong>
              {e.kind === 'deliver' ? 'Response recorded' : e.kind === 'reopen' ? 'Reopened' : actions[e.kind]}
            </strong>
            <small>
              {when(e.at)} · {buildName(e.build)}
            </small>
            {e.body && <p>{e.body}</p>}
            {e.verify && (
              <details>
                <summary>Verification steps</summary>
                <p>{e.verify}</p>
              </details>
            )}
          </div>
        ))}
        {full ? (
          <p>This discussion is full. Open a new request to continue.</p>
        ) : (
          <>
            {eligible(t) && (
              <div className="rv-row">
                <button className="rv-switch" aria-pressed={!response} onClick={() => edit(false)}>
                  Reply
                </button>
                <button className="rv-switch" aria-pressed={response} onClick={focusResponse}>
                  Record response
                </button>
              </div>
            )}
            {response && (
              <p>
                Record the developer’s report against the current project. This does not apply changes or run
                Codex.
              </p>
            )}
            <label>
              {response ? 'What changed?' : resolved ? 'Reason to reopen' : 'Your reply'}
              <textarea
                ref={composer}
                maxLength={3000}
                rows={3}
                placeholder={
                  response
                    ? 'Paste the response or describe the work completed.'
                    : 'Add a note or describe what still needs work.'
                }
                value={message}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            {response && (
              <label>
                How to verify · one step per line
                <textarea
                  maxLength={1600}
                  rows={4}
                  value={instructions}
                  onChange={(e) => verify(e.target.value)}
                />
              </label>
            )}
            <div className="rv-row">
              {response ? (
                <button
                  className="ml-btn primary"
                  disabled={!message.trim() || !instructions.trim()}
                  onClick={() => submit('deliver')}
                >
                  Mark ready for review
                </button>
              ) : (
                <>
                  {ready || resolved ? (
                    <button className="ml-btn" disabled={!message.trim()} onClick={() => submit('reopen')}>
                      {resolved ? 'Reopen request' : 'Request changes'}
                    </button>
                  ) : (
                    <button className="ml-btn primary" disabled={!message.trim()} onClick={() => submit('reply')}>
                      Post reply
                    </button>
                  )}
                  {!resolved && (
                    <button className={'ml-btn' + (ready ? ' primary' : '')} onClick={() => submit('resolve')}>
                      <Check />
                      Resolve request
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </section>
    </>
  )
}
