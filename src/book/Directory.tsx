import { ArrowUpRight, ChevronDown, FlaskConical } from 'lucide-react'
import { currentGame } from '../model'
import { systemSummary } from '../engine/cartridge/systems'
import { expected } from '../checks/model'
import { missionData, missionKey } from '../director/mission'
import type { PanelProps } from '../types'
import { linkedField, gameFields } from './model'
import { displayValue, resolveBinding } from '../workshop/systems'

export function Directory({ project, navigate }: Pick<PanelProps, 'project' | 'navigate'>) {
  const game = currentGame(project)
  if (!game) return null
  const checks = project.playtests?.filter((c) => c.gameId === game.id) || []
  const mission = game.systems?.find((s) => s.key === missionKey)
  const planned = missionData(project.beats, mission)
  const facts = gameFields(project)
  const systems = game.systems || []
  return (
    <>
      {(mission || planned) && (
        <div className="dr-connection">
          {mission && planned
            ? JSON.stringify(mission.value) === JSON.stringify(planned.value)
              ? 'Mission steps match the storyboard.'
              : 'Game steps differ from the storyboard. Review the plan before syncing.'
            : mission
              ? 'Game has a mission without a storyboard plan.'
              : 'The storyboard mission is ready to connect to the game.'}
          <button className="gd-outline" onClick={() => navigate('storyboard')}>
            Open storyboard
            <ArrowUpRight />
          </button>
        </div>
      )}
      {systems.length > 0 && (
        <section className="dr-directory">
          <h3>Game data</h3>
          {systems.map((s) => {
            const fact = facts.find((f) => f.id === 'system/' + game.id + '/' + s.key)!
            const linked = project.sections.filter((section) => linkedField(section.factKeys || [], fact))
            const editors =
              project.cartridges?.filter((c) => {
                if (c.kind !== 'tool') return false
                const link = resolveBinding(project, c.editor)
                return link?.system.key === s.key || link?.inputs?.some((input) => input.key === s.key)
              }) || []
            return (
              <details key={s.key}>
                <summary>
                  <ChevronDown />
                  <strong>{s.title}</strong>
                  <span>{systemSummary(s)}</span>
                </summary>
                {s.description && <p>{s.description}</p>}
                {!!editors.length && (
                  <small>
                    Connected tools ·{' '}
                    {editors
                      .map(
                        (c) =>
                          c.title +
                          (c.editor?.system.key === s.key || c.editor?.editableInputs?.includes(s.key)
                            ? ' (edits)'
                            : ' (reads)'),
                      )
                      .join(', ')}
                  </small>
                )}
                {!!linked.length && (
                  <div className="dr-backlinks">
                    {linked.map((section) => (
                      <button key={section.id} onClick={() => navigate('doc', undefined, section.id)}>
                        {section.title}
                        <ArrowUpRight />
                      </button>
                    ))}
                  </div>
                )}
                {s.kind === 'fields' ? (
                  s.fields.map((f) => (
                    <p key={f.key}>
                      {f.label} · {displayValue(s.value[f.key])}
                    </p>
                  ))
                ) : s.kind === 'grid' ? (
                  <div
                    className="dr-board"
                    style={{ gridTemplateColumns: 'repeat(' + s.value[0].length + ',1fr)' }}
                  >
                    {s.value.flatMap((line, y) =>
                      Array.from(line, (ch, x) => {
                        const tile = s.tiles.find((t) => t.key === ch)
                        return <i key={y + '-' + x} style={{ background: tile?.color }} title={tile?.label} />
                      }),
                    )}
                  </div>
                ) : (
                  <div className="dr-entries">
                    {s.value.map((r, i) => {
                      const title = String(r.label || r.name || r.title || r.objective || 'Row ' + (i + 1))
                      const target =
                        s.kind === 'scene' || s.kind === 'stage' || s.kind === 'behavior'
                          ? String(r.id)
                          : 'row/' + i
                      const aliases =
                        s.kind === 'stage'
                          ? project.beats.filter(
                              (b) =>
                                (b.subject?.game === game.id && b.subject.object === s.key + '/' + r.id) ||
                                b.objective?.target === s.key + '/' + r.id,
                            )
                          : s.kind === 'scene'
                            ? project.beats.filter(
                                (b) =>
                                  (b.subject?.game === game.id &&
                                    b.subject.layout === s.key &&
                                    b.subject.object === r.id) ||
                                  b.objective?.target === r.id,
                              )
                            : []
                      return (
                        <div key={i}>
                          <button onClick={() => navigate('tools', 'system/' + s.key, target)}>
                            <strong>{title}</strong>
                            <ArrowUpRight />
                          </button>
                          <small>
                            {s.fields
                              .filter((f) => String(r[f.key]) !== title && r[f.key] !== '' && f.key !== 'beat')
                              .map((f) => f.label + ' ' + displayValue(r[f.key]))
                              .join(' · ')}
                          </small>
                          {!!aliases.length && (
                            <div className="dr-backlinks">
                              {aliases.map((b) => (
                                <button key={b.id} onClick={() => navigate('storyboard', undefined, b.id)}>
                                  Beat · {b.title}
                                  <ArrowUpRight />
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
                <button className="gd-outline" onClick={() => navigate('tools', 'system/' + s.key)}>
                  Open editor
                  <ArrowUpRight />
                </button>
              </details>
            )
          })}
        </section>
      )}
      {!!checks.length && (
        <section className="dr-directory">
          <h3>Playtest checks</h3>
          {checks.map((check) => (
            <button key={check.id} onClick={() => navigate('play', undefined, check.id)}>
              <FlaskConical />
              {check.name}
              <small>{expected(check.expect)}</small>
              <ArrowUpRight />
            </button>
          ))}
        </section>
      )}
    </>
  )
}
