import { useState, useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { LinkedChecks } from '../book/LinkedChecks'
import { Checks } from '../checks/Checks'
import { Check, Play, RotateCcw, Pause, FlaskConical } from 'lucide-react'
import { StartupCheck } from '../custom/StartupCheck'
import { AudioButton } from '../custom/AudioButton'
import { mountCartridge, type CartridgeStatus, type CartridgeController } from '../engine/cartridge'
import type { GameSystem, EditorLink } from '../engine/cartridge/systems'
import { impact } from '../book/continuity'
import { ImpactList } from '../custom/Changes'
import { currentGame } from '../model'
import { Icon, Modal } from '../ui'
import type { PanelProps } from '../types'
import { applySystem, logicChanged, bindingCurrent, systemDiff, withProposal, type Build } from './systems'
import './systems.css'

export function TestPlayer({
  game,
  fail,
  onReady,
}: {
  game: Build
  fail: (msg: string) => void
  onReady?: () => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const engine = useRef<CartridgeController | undefined>(undefined)
  const [status, setStatus] = useState<CartridgeStatus>()
  const [paused, pause] = useState(false)
  const [error, report] = useState('')
  useEffect(() => {
    let live = true
    const problem = (e: Error) => {
      if (!live) return
      report(e.message)
      fail(e.message)
    }
    void mountCartridge(
      ref.current!,
      game,
      (s) => {
        if (live) setStatus(s)
      },
      problem,
    ).then((c) => {
      if (!live) return c.destroy()
      engine.current = c
      if (onReady) onReady()
      else ref.current?.focus({ preventScroll: true })
    }, problem)
    return () => {
      live = false
      engine.current?.destroy()
      engine.current = undefined
    }
  }, [game])
  const play = (next: boolean) => {
    engine.current?.pause(next)
    pause(next)
    if (!next) ref.current?.focus({ preventScroll: true })
  }
  return (
    <div className="gs-player">
      <canvas width={960} height={540} ref={ref} aria-label="Test proposed changes" />
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <div className="gs-actions">
          <Icon
            title={paused ? 'Resume test' : 'Pause test'}
            disabled={!status || status.won}
            onClick={() => play(!paused)}
          >
            {paused ? <Play /> : <Pause />}
          </Icon>
          <Icon
            title="Restart test"
            disabled={!status}
            onClick={() => {
              engine.current?.reset()
              play(false)
            }}
          >
            <RotateCcw />
          </Icon>
          <AudioButton engine={engine} canvas={ref} disabled={!status} />
          <b role="status">
            {status
              ? (status.won ? 'Complete · ' : '') + status.score + (status.goal ? ' / ' + status.goal : '')
              : 'Starting…'}
          </b>
          <span>{status?.hint}</span>
        </div>
      )}
      <div className="gs-touch">
        {['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].map((k, i) => (
          <button
            key={k}
            className="ml-btn"
            disabled={paused || !status || status.won}
            onPointerDown={(e) => {
              e.preventDefault()
              e.currentTarget.setPointerCapture(e.pointerId)
              engine.current?.input(k, true)
            }}
            onLostPointerCapture={() => engine.current?.input(k, false)}
          >
            {['←', '→', '↑', '↓', 'Space'][i]}
          </button>
        ))}
      </div>
    </div>
  )
}

type Props = Pick<PanelProps, 'project' | 'update'> & {
  editor: EditorLink
  proposed: GameSystem
  extras?: GameSystem[]
  onApply: () => void
  disabled?: boolean
  reviewOnly?: () => void
}

export function SystemReview({ editor, project, proposed, extras, update, onApply, disabled, reviewOnly }: Props) {
  const game = currentGame(project)
  const [modal, open] = useState<'test' | 'review' | undefined>(reviewOnly ? 'review' : undefined)
  const [problem, fail] = useState('')
  const [failed, mark] = useState<Build>()
  const [checking, showChecks] = useState(false)
  const [startup, verify] = useState<{ game: Build; owner: typeof project }>()
  const [last, remember] = useState<{ game: Build; summary: string; passed: boolean }>()
  const before = editor.system
  const groups = useMemo(() => {
    const comparisons = [
      { original: before, value: proposed },
      ...(extras || []).map((value) => ({ original: editor.inputs?.find((s) => s.key === value.key), value })),
    ]
    return comparisons.flatMap(({ original, value }) => {
      if (!original) return []
      const lines = systemDiff(original, value)
      return lines.length ? [{ name: original.title, lines }] : []
    })
  }, [before, proposed, extras, editor.inputs])
  const changes = groups.flatMap((g) => g.lines.map((line) => (groups.length > 1 ? g.name + ' · ' + line : line)))
  const subject = groups.length ? groups.map((g) => g.name).join(', ') : before.title
  const label = groups.length > 1 ? groups.length + ' game editors' : subject
  const test = useMemo(() => {
    if (!game || game.id !== editor.gameId) return { error: 'The editor belongs to another game.' }
    try {
      if (editor.inputs?.length && !bindingCurrent(project, editor))
        return { error: 'The tool’s input data changed. Reopen this tool to see the latest values.' }
      return { game: withProposal(game, editor, proposed, extras) }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [game, editor.gameId, editor.inputs, editor.editableInputs, before, proposed, extras])
  const affected = useMemo(
    () =>
      modal === 'review' && test.game
        ? impact(project, {
            ...project,
            cartridges: project.cartridges?.map((c) => (c.id === test.game?.id ? test.game : c)),
          })
        : [],
    [test.game, project, modal],
  )
  const blocked = !!disabled || !test.game || failed === test.game
  const close = () => {
    reviewOnly?.()
    showChecks(false)
    open(undefined)
    fail('')
  }
  function apply() {
    if (blocked || !changes.length) return
    try {
      const patch = applySystem(project, editor, proposed, extras)
      update(patch, 'Updated ' + subject, ('Before ' + label).slice(0, 80))
      close()
      onApply()
    } catch (e) {
      fail((e as Error).message)
    }
  }
  if (startup)
    return (
      <StartupCheck
        game={startup.game}
        stale={!!disabled || test.game !== startup.game || project !== startup.owner}
        accept={() => {
          verify(undefined)
          apply()
        }}
        cancel={() => verify(undefined)}
        failed={(reason) => {
          fail('Startup failed. ' + reason)
          mark(startup.game)
        }}
      />
    )
  if (checking && game && test.game) {
    const draft = test.game
    // Keep the checks out of editor-specific form styles and keyboard shortcuts.
    return createPortal(
      <Checks
        project={project}
        update={update}
        game={draft}
        saved={game}
        comparison="Proposed values"
        connected={false}
        close={() => showChecks(false)}
        onResult={(summary, passed) => remember({ game: draft, summary, passed })}
      />,
      document.querySelector('.studio') || document.body,
    )
  }
  if (reviewOnly && !test.game)
    return (
      <Modal title="Review values" close={close}>
        <p role="alert">{test.error}</p>
      </Modal>
    )
  return (
    <>
      {reviewOnly ? null : test.error ? (
        <p role="alert">{test.error}</p>
      ) : (
        <>
          <button
            type="button"
            className="ml-btn"
            disabled={disabled}
            onClick={() => {
              open('test')
              mark(undefined)
            }}
          >
            <Play /> Test in game
          </button>
          <button
            type="button"
            className="ml-btn primary"
            disabled={blocked || !changes.length}
            onClick={() => open('review')}
          >
            Review changes{changes.length ? ' (' + changes.length + ')' : ''}
          </button>
        </>
      )}
      {modal && test.game && (
        <Modal wide title={modal === 'test' ? 'Test in ' + test.game.title : 'Review ' + label} close={close}>
          <div className="gs-review">
            {logicChanged(game, editor) && (
              <p role="status" className="ct-logic">
                The game code or settings changed after this tool was built. Test its results in the current game.
              </p>
            )}
            {modal === 'test' ? (
              <TestPlayer game={test.game} fail={() => mark(test.game)} />
            ) : (
              <ul>
                {changes.map((change, i) => (
                  <li key={i}>{change}</li>
                ))}
              </ul>
            )}
            {!!affected.length && (
              <div className="ct-impact-banner">
                <strong>
                  {affected.some((a) => a.kind === 'World guide')
                    ? 'Linked decisions and world entries'
                    : 'Linked design decisions'}
                </strong>
                <ImpactList items={affected} />
                <small>Your document text stays locked. Live values follow the game.</small>
              </div>
            )}
            {modal === 'review' && !!changes.length && <LinkedChecks project={project} proposed={test.game} />}
            {last?.game === test.game && (
              <p role="status" className={last.passed ? 'gs-check-pass' : 'gs-check-fail'}>
                Last run · {last.summary}
              </p>
            )}
            {problem && <p role="alert">{problem}</p>}
            <p>
              {groups.length > 1
                ? 'These changes will be saved together in one version.'
                : "Only this game's " + subject + ' data will change.'}{' '}
              You can restore the previous version from Project history.
            </p>
            <div className="ml-actions">
              <button type="button" className="ml-btn" onClick={close}>
                {reviewOnly ? 'Back to chat' : 'Back to editor'}
              </button>
              {changes.length > 0 && (
                <button type="button" className="ml-btn" disabled={disabled} onClick={() => showChecks(true)}>
                  <FlaskConical /> Playtest checks
                </button>
              )}
              {modal === 'test' ? (
                <button
                  type="button"
                  className="ml-btn primary"
                  disabled={blocked || !changes.length}
                  onClick={() => open('review')}
                >
                  Review changes
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="ml-btn"
                    disabled={disabled}
                    onClick={() => {
                      mark(undefined)
                      open('test')
                    }}
                  >
                    <Play /> Test in game
                  </button>
                  <button
                    type="button"
                    className="ml-btn primary"
                    disabled={blocked || !changes.length}
                    onClick={() => {
                      if (test.game) verify({ game: test.game, owner: project })
                    }}
                  >
                    <Check /> Apply to game
                  </button>
                </>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
