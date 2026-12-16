import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { firstDifference, stepName, type Assessment, type Observation } from './evidence'
import { actual } from './model'

type Props = {
  evidence: Observation
  review?: Assessment
  connected: boolean
  busy: boolean
  submit: (attach: boolean) => void
  inspect: (side: number, i: number) => void
  mark: (side: number, i: number) => void
  next: (message: string) => void
}

export function Feedback({ evidence, review, connected, busy, submit, inspect, mark, next }: Props) {
  const [image, include] = useState(false)
  const { runs, focus } = evidence
  const initial = runs[0],
    target = runs.at(-1)!
  const diff = runs.length === 2 && firstDifference(initial.states, target.states)
  const focusLabel = runs[focus.run].title + ' · ' + stepName(focus.action)
  return (
    <div className="pc-feedback">
      {diff ? (
        <button className="ml-link" onClick={() => inspect(target.states[diff.index] ? 1 : 0, diff.index)}>
          First difference · {stepName(diff.index)} · {diff.label}
        </button>
      ) : (
        runs.length === 2 && (
          <small>
            Both timelines have the same scores, goals, win states and hints, including any game measurements.
          </small>
        )
      )}
      {connected && (
        <details>
          <summary>
            <Sparkles size={15} /> Review results with Codex
          </summary>
          <p>
            Share the check, actions and recorded states, including hints and game measurements. Game source, chat
            and project files stay local.
          </p>
          <label>
            <input type="checkbox" checked={image} disabled={busy} onChange={(e) => include(e.target.checked)} />{' '}
            Include one frame · {focusLabel}
          </label>
          {image && (
            <small>Codex may suggest an area to highlight on this frame. Review it in the Director.</small>
          )}
          <button className="ml-btn" disabled={busy} onClick={() => submit(image)}>
            {busy ? 'Reviewing…' : review ? 'Review again' : 'Ask Codex to review'}
          </button>
          {review && (
            <>
              <p className="pc-summary">{review.summary}</p>
              {review.findings.map((f, i) => (
                <article key={i}>
                  <button className="ml-link" onClick={() => inspect(f.run, f.action)}>
                    {runs[f.run].title} · {stepName(f.action)}
                  </button>
                  <small>{actual(runs[f.run].states[f.action], evidence.check.expect)}</small>
                  <p>{f.note}</p>
                  <p>{f.suggestion}</p>
                  {f.box && (
                    <button className="ml-btn" disabled={busy} onClick={() => mark(f.run, f.action)}>
                      Review suggested area
                    </button>
                  )}
                </article>
              ))}
              <p>
                <b>Next check</b> · {review.next}
              </p>
              <button className="ml-link" onClick={() => next(review.next)}>
                Use as test goal
              </button>
              <small>Save frame adds this feedback to the storyboard alongside your selected result.</small>
            </>
          )}
        </details>
      )}
    </div>
  )
}
