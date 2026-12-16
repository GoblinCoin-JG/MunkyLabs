import { Check, CircleDashed, Clock3, LoaderCircle } from 'lucide-react'
import { passLabels, ideaLabels, validIdeas } from '../ai/passes'
import type { Preview } from './previews'
import './generation.css'

export function RunOptions({
  passes,
  choose,
  ideas,
  edit,
}: {
  passes: number
  choose: (n: number) => void
  ideas?: string[]
  edit: (values: string[]) => void
}) {
  return (
    <div className="cg-options">
      <label>
        <Clock3 size={15} />
        Generation
        <select aria-label="Generation mode" value={passes} onChange={(e) => choose(+e.target.value)}>
          <option value={0}>In this tab</option>
          {ideas && <option value={-1}>Compare different ideas</option>}
          <option value={1}>Background · Build</option>
          <option value={2}>Background · Build and check controls</option>
          <option value={3}>Background · Build, check and refine</option>
        </select>
      </label>
      {ideas && passes === -1 && (
        <>
          <small>
            Describe the shared goal above, then choose how each prototype should approach it. This makes up to{' '}
            {ideas.length} Codex requests, one at a time, from the same saved game. Leave the local server running.
            Drafts stay available here for seven days.
          </small>
          {ideas.map((idea, i) => (
            <label className="cg-idea" key={i}>
              {ideaLabels[i]}
              <input
                value={idea}
                maxLength={240}
                onChange={(e) => edit(ideas.map((v, j) => (i === j ? e.target.value : v)))}
              />
            </label>
          ))}
          {!validIdeas(ideas, ideas.length) && <small role="alert">Give each idea a different approach.</small>}
          <button
            type="button"
            className="ml-link"
            onClick={() =>
              edit(
                ideas.length === 3 ? ideas.slice(0, 2) : [...ideas, 'Try a surprising but intuitive alternative.'],
              )
            }
          >
            {ideas.length === 3 ? 'Use two ideas' : 'Add a third idea'}
          </button>
        </>
      )}
      {passes > 0 && (
        <small>
          Up to {passes} Codex {passes === 1 ? 'request' : 'requests'}. Keep the local server running. This browser
          keeps your brief, attachments and drafts for seven days.{' '}
          {passes > 1 ? 'Extra passes review the source. Playtest the result before applying.' : ''}
        </small>
      )}
    </div>
  )
}
export function RunProgress({ job, elapsed, cancel }: { job: Preview; elapsed: number; cancel: () => void }) {
  const run = job.background!
  const labels = run.record.ideas ? ideaLabels : passLabels
  const {
    confirmed,
    completed,
    stopping,
    reconnecting,
    record: { total },
  } = run
  return (
    <div className="cg-progress" role="status">
      <div className="cg-heading">
        <LoaderCircle className="ct-spin" size={17} />
        <strong>
          {reconnecting
            ? 'Reconnecting to the studio…'
            : stopping
              ? 'Stopping generation…'
              : !confirmed
                ? 'Preparing background run…'
                : 'Pass ' +
                  Math.min(completed + 1, total) +
                  ' of ' +
                  total +
                  ' · ' +
                  labels[Math.min(completed, total - 1)]}
        </strong>
        <small>{elapsed}s</small>
        <button type="button" className="ml-btn" onClick={cancel} disabled={stopping || !confirmed}>
          Stop run
        </button>
      </div>
      <div className="cg-track">
        {labels.slice(0, total).map((name, i) => (
          <span key={name} data-done={i < completed} data-current={i === completed}>
            {i < completed ? <Check size={13} /> : <CircleDashed size={13} />}
            {name}
          </span>
        ))}
      </div>
      <small>
        {reconnecting
          ? 'Checking the original request. No new passes will be submitted.'
          : stopping
            ? 'Any finished passes will be available for review.'
            : confirmed
              ? 'You can close this tab. Leave the studio server running and return in this browser.'
              : 'Keep this tab open until the studio accepts your request.'}
      </small>
    </div>
  )
}
export function PassPicker({
  job,
  choose,
  resume,
}: {
  job: Preview
  choose: (index: number) => void
  resume?: () => void
}) {
  const record = job.background!.record
  const remaining = record.total - record.steps.length
  return (
    <div className="cg-picker">
      <div className="cg-heading">
        <Clock3 size={16} />
        <strong>{record.ideas ? 'Compare ideas' : 'Background preview'}</strong>
        <small>
          {record.steps.length} of {record.total} complete
        </small>
      </div>
      {record.steps.length > 1 && (
        <div className="cg-passes" role="group" aria-label="Review a pass">
          {record.steps.map((_, index) => (
            <button
              key={index}
              className="ml-btn"
              aria-pressed={index === record.selected}
              onClick={() => choose(index)}
            >
              {record.ideas ? ideaLabels[index] : index + 1 + ' · ' + passLabels[index]}
              {record.broken.includes(index) ? ' · Failed' : ''}
            </button>
          ))}
        </div>
      )}
      {record.ideas && <span className="cg-direction">{record.ideas[record.selected]}</span>}
      {record.failure && (
        <span role="alert">
          {record.failure} {remaining > 0 && 'You can keep the last completed pass.'}
        </span>
      )}
      {remaining > 0 && resume && record.selected === record.steps.length - 1 && (
        <button className="ml-link" onClick={resume}>
          {record.ideas ? 'Generate remaining ideas' : 'Continue from pass ' + record.steps.length} · {remaining}{' '}
          more {remaining === 1 ? 'request' : 'requests'}
        </button>
      )}
      <small>
        {record.ideas
          ? 'Open the comparison lab to play ideas together. Keep favorites in history before applying, discarding or requesting another edit.'
          : 'Choose the version to keep. Your saved project stays unchanged until you apply it.'}
      </small>
    </div>
  )
}
