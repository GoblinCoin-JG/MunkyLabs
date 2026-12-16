import { useMemo, useState } from 'react'
import { GitMerge, Check } from 'lucide-react'
import { changes } from '../book/continuity'
import { Modal } from '../ui'
import type { Build } from '../workshop/systems'
import { combineGames, type Choices } from './reconcile'
import './reconcile.css'

function ChangeList({ label, items }: { label: string; items: string[] }) {
  return (
    <details className="rc-summary" open={items.length <= 5}>
      <summary>
        {label} ({items.length})
      </summary>
      {items.length ? (
        <ul>
          {items.map((message, i) => (
            <li key={i}>{message}</li>
          ))}
        </ul>
      ) : (
        <small>No changes in this version.</small>
      )}
    </details>
  )
}

export function Reconcile({
  base,
  saved,
  draft,
  close,
  preview,
}: {
  base: Build
  saved: Build
  draft: Build
  close: () => void
  preview: (game: Build) => void
}) {
  const [picks, choose] = useState<Choices>({})
  const [current, proposal] = useMemo(
    () => [changes(base, saved, true), changes(base, draft, true)],
    [base, saved, draft],
  )
  const { candidate, conflicts, issue } = useMemo(
    () => combineGames(base, saved, draft, picks),
    [base, saved, draft, picks],
  )
  const remaining = conflicts.filter((c) => !picks[c.id]).length
  return (
    <Modal title="Combine game edits" close={close} wide>
      <div className="rc-content">
        <p>
          The game changed after this draft started. Independent edits carry over from both versions. You can play
          the result before saving.
        </p>
        <div className="rc-pair">
          <ChangeList label="Saved since then" items={current} />
          <ChangeList label="In the draft" items={proposal} />
        </div>
        {!!conflicts.length && <strong>Choose what to keep where both versions changed the same thing.</strong>}
        {conflicts.map((c) => (
          <fieldset key={c.id} className="rc-conflict">
            <legend>{c.name}</legend>
            <small>Originally · {c.before}</small>
            {c.hint && <small>{c.hint}</small>}
            <div className="rc-pair">
              {(['saved', 'draft'] as const).map((side) => (
                <label key={side} className={picks[c.id] === side ? 'rc-chosen' : ''}>
                  <input
                    type="radio"
                    checked={picks[c.id] === side}
                    name={'choice/' + c.id}
                    onChange={() => choose({ ...picks, [c.id]: side })}
                  />
                  <span>
                    <b>{side === 'saved' ? 'Saved' : 'Draft'}</b>
                    {c[side]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        {issue ? (
          <p role="alert">{issue}</p>
        ) : candidate ? (
          <>
            <ChangeList label="Changes to your saved game" items={changes(saved, candidate, true)} />
            <div className="rc-ready" role="status">
              <Check size={16} />
              {conflicts.length ? 'All choices made.' : 'No conflicts.'} Both versions stay intact until you apply.
            </div>
          </>
        ) : (
          <small role="status">
            Choose {remaining === 1 ? 'one more value' : remaining + ' more values'} to preview the result.
          </small>
        )}
        <div className="ml-actions">
          <button className="ml-btn" onClick={close}>
            Cancel
          </button>
          <button className="ml-btn primary" disabled={!candidate} onClick={() => candidate && preview(candidate)}>
            <GitMerge />
            Preview combined game
          </button>
        </div>
      </div>
    </Modal>
  )
}
