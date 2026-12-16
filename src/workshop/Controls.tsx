import { useEffect, useState } from 'react'
import { Dices, Undo2 } from 'lucide-react'
import type { GameSettings, ToolKey } from '../ai/types'
import { describe, fields, gridSize, name, valueOf } from './tools'
import type { Tuning } from './tools'

function Seed({ label, value, set }: { label: string; value: number; set: (n: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  return (
    <div className="ws-seed">
      <input
        aria-label={label}
        type="number"
        value={text}
        min={fields.seed.min}
        max={fields.seed.max}
        onChange={(e) => {
          setText(e.target.value)
          if (e.target.value && e.target.validity.valid) set(e.target.valueAsNumber)
        }}
        onBlur={() => setText(String(value))}
      />
      <button
        className="ws-icon"
        aria-label="Randomize seed"
        title="Randomize seed"
        onClick={() => set(Math.floor(Math.random() * 99999))}
      >
        <Dices />
      </button>
    </div>
  )
}

export function Controls({
  keys,
  base,
  game,
  tune,
}: {
  keys: ToolKey[]
  base: GameSettings
  game: GameSettings
  tune: (patch: Tuning) => void
}) {
  return keys.map((key) => {
    const label = name(key, game.kind)
    const { options, min, max, step } = fields[key]
    const value = valueOf(key, game)
    const before = valueOf(key, base)
    const set = (next: number | string) => tune({ [key]: next })
    const reset = before !== value && (
      <button
        className="ws-icon ws-undo"
        title={'Restore ' + label}
        aria-label={'Restore ' + label}
        onClick={() => set(before)}
      >
        <Undo2 />
      </button>
    )
    const grid = key === 'goal' && game.kind === 'puzzle'
    return (
      <div key={key} className="ws-control">
        <div>
          <span>{label}</span>
          {reset}
          {key === 'seed' ? (
            <Seed label={label} value={Number(value)} set={set} />
          ) : (
            !options && <output>{describe(key, value, game.kind)}</output>
          )}
        </div>
        {key === 'seed' ? null : grid || options ? (
          <div role="group" aria-label={label} className="ws-choices">
            {(options || [4, 9, 16, 25]).map((opt) => (
              <button
                key={opt}
                aria-pressed={grid ? gridSize(Number(value)) === Math.sqrt(Number(opt)) : value === opt}
                onClick={() => set(opt)}
              >
                {describe(key, opt, game.kind)}
              </button>
            ))}
          </div>
        ) : typeof value === 'number' ? (
          <input
            type="range"
            aria-label={label}
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => set(e.target.valueAsNumber)}
            style={{
              background:
                'linear-gradient(to right, var(--accent) ' +
                (100 * (value - min!)) / (max! - min!) +
                '%,var(--line) 0)',
            }}
          />
        ) : (
          <input aria-label={label} type="color" value={value} onChange={(e) => set(e.target.value)} />
        )}
      </div>
    )
  })
}
