import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Box, Wind, Footprints, Grid2x2, Shuffle } from 'lucide-react'
import type { GameKind } from '../ai/types'
import { kinds, startingGame } from '../model'
import type { PanelProps } from '../types'
import { Modal } from '../ui'
import { Preview } from '../workshop/Preview'
import { impact } from '../book/continuity'
import { ImpactList } from './Changes'
import './templates.css'

type Props = Pick<PanelProps, 'project' | 'update'> & { dimension: string; close: () => void; done: () => void }
const templates = [
  { kind: 'platformer', icon: Footprints, how: 'Jump between platforms and collect the gems in order.' },
  { kind: 'puzzle', icon: Grid2x2, how: 'Switch off every tile. Each move also flips the neighboring tiles.' },
  { kind: 'flight2d', icon: Wind, how: 'Fly between islands and pick up each letter.' },
  { kind: 'flight3d', icon: Box, how: 'Steer through the rings over the islands.' },
] as const

export function TemplateGallery({ project, update, dimension, close, done }: Props) {
  const [kind, choose] = useState<GameKind>(dimension === '3D' ? 'flight3d' : 'platformer')
  const [count, goals] = useState(5)
  const [size, grid] = useState(3)
  const [seed, roll] = useState(42)
  const [ready, activate] = useState(false)
  const puzzle = kind === 'puzzle'
  const { how } = templates.find((t) => t.kind === kind)!
  const game = useMemo(
    () => ({ ...startingGame(project.name, kind, project.accent), seed, goal: puzzle ? size * size : count }),
    [kind, count, project.name, project.accent, seed, size, puzzle],
  )
  const warnings = useMemo(() => impact(project, { ...project, game, concept: undefined }), [project, game])
  function apply() {
    if (!ready || !project.concept) return
    update({ game, concept: undefined, activeGameId: undefined }, 'Started ' + kinds[kind], 'Before first game')
    done()
  }
  return createPortal(
    <Modal wide title="Choose a playable template" close={close}>
      <div className="tg-gallery">
        <div className="tg-options" role="group" aria-label="Templates">
          {templates.map(({ kind: k, icon: Icon }) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                if (kind !== k) {
                  activate(false)
                  choose(k)
                }
              }}
              aria-pressed={k === kind}
            >
              <Icon />
              {kinds[k]}
            </button>
          ))}
        </div>
        <div className="tg-row">
          <div className="ws-root">
            <Preview key={kind} game={game} onReady={activate} prompt="" busy={false} />
          </div>
          <div className="tg-side">
            <strong>{kinds[kind]}</strong>
            <p>{how}</p>
            <label>
              {puzzle ? 'Board size' : 'Goal'}
              <select
                aria-label={puzzle ? 'Board size' : 'Goal'}
                value={puzzle ? size : count}
                onChange={(e) => (puzzle ? grid : goals)(Number(e.target.value))}
              >
                {(puzzle ? [2, 3, 4, 5] : [3, 5, 8, 12, 20]).map((n) => (
                  <option key={n} value={n}>
                    {puzzle
                      ? n + ' × ' + n
                      : n + ' ' + (kind === 'platformer' ? 'gems' : kind === 'flight3d' ? 'rings' : 'letters')}
                  </option>
                ))}
              </select>
            </label>
            <button className="ml-btn" type="button" onClick={() => roll((seed * 48271) % 2147483647)}>
              <Shuffle size={16} />
              {puzzle ? 'Shuffle tiles' : 'Change scenery'}
            </button>
            <p>
              Try the controls here. Using a template makes it the current game in <b>{project.name}</b>. Your
              ideas and plans stay in the project.
            </p>
            {project.editorPlans?.length ? (
              <p>Templates have their own tools. To use your editor plans with Codex, return to the game brief.</p>
            ) : null}
          </div>
        </div>
        {!!warnings.length && <ImpactList items={warnings} />}
        <div className="tg-end">
          <small>Applying creates a “Before first game” checkpoint.</small>
          <button className="ml-btn" onClick={close}>
            Cancel
          </button>
          <button className="ml-btn primary" disabled={!ready} onClick={apply}>
            Use this template
          </button>
        </div>
      </div>
    </Modal>,
    document.body,
  )
}
