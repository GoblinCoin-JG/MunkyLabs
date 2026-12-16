import { useEffect, useState } from 'react'
import { Clapperboard, Flag } from 'lucide-react'
import { flowFromRows } from '../engine/cartridge/missionFlow'
import type { Row, Field } from '../engine/cartridge/systems'
import { Fields } from './RecordEditor'

type Props = {
  rows: Row[]
  fields: Field[]
  jump?: { id: string }
  change: (rows: Row[]) => void
  open: (id: string) => void
  dirty: boolean
}

export function MissionSteps({ rows, fields, jump, change, open, dirty }: Props) {
  const [index, select] = useState(0)
  useEffect(() => {
    if (!jump?.id.startsWith('row/')) return
    const i = Number(jump.id.slice(4))
    if (Number.isInteger(i) && rows[i]) select(i)
  }, [jump])
  const at = Math.min(index, rows.length - 1)
  const current = rows[at]
  const flow = flowFromRows(rows)
  const rule = flow?.rules[at]
  const parents = rule ? rule.requires : at ? [at] : []
  const editable = fields.filter((f) => !['beat', 'requires', 'match'].includes(f.key))
  return (
    <section className="gs-mission">
      <nav aria-label="Game objectives">
        {rows.map((row, i) => (
          <button type="button" key={String(row.beat)} aria-pressed={i === at} onClick={() => select(i)}>
            <b>{i + 1}</b>
            <span>{String(row.title) || 'Step ' + (i + 1)}</span>
            {(flow ? flow.ends.includes(i + 1) : i === rows.length - 1) && (
              <Flag size={14} aria-label="End step" />
            )}
          </button>
        ))}
      </nav>
      <div>
        <div className="gs-bar">
          <b>
            {parents.length
              ? 'After ' +
                parents
                  .map((n) => String(rows[n - 1].title) || 'Step ' + n)
                  .join(rule?.match === 'Any' ? ' or ' : ' and ')
              : 'Available at the start'}
          </b>
          <button
            type="button"
            className="ml-link row"
            disabled={dirty}
            onClick={() => open(String(current.beat))}
          >
            <Clapperboard size={15} />
            Edit mission plan
          </button>
        </div>
        <Fields
          key={at}
          fields={editable}
          row={current}
          change={(row) => change(rows.map((r, i) => (i === at ? row : r)))}
        />
        <small>
          {dirty
            ? 'Apply or reset these edits before opening the storyboard.'
            : 'Changes here affect the game. Use the storyboard to add or reorder steps and adjust unlock rules.'}
        </small>
      </div>
    </section>
  )
}
