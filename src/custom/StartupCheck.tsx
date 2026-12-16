import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { mountCartridge, type Cartridge } from '../engine/cartridge'
import { Modal } from '../ui'

// Runs after an explicit Apply or file save. Opening a project or restoring a draft
// must never start guest code. No input, audio, network request or frame export.
async function startup(game: Cartridge, signal: AbortSignal) {
  const canvas = document.createElement('canvas')
  const player = await mountCartridge(canvas, game, undefined, undefined, undefined, undefined, signal)
  try {
    // Exercise the initial view and the first few time-dependent frames.
    await player.advanceTime(200)
  } finally {
    player.destroy()
  }
}

type Props = {
  game: Cartridge
  stale: boolean
  accept: () => void
  cancel: () => void
  failed: (reason: string) => void
  fix?: (reason: string) => void
}
export function StartupCheck({ game, stale, accept, cancel, failed, fix }: Props) {
  const [problem, report] = useState('')
  const task = useRef<AbortController | null>(null)
  const current = useRef({ accept, failed, stale })
  useLayoutEffect(() => {
    current.current = { accept, failed, stale }
  })
  useEffect(() => {
    if (stale) return
    const ctrl = new AbortController()
    task.current = ctrl
    void startup(game, ctrl.signal).then(
      () => {
        if (!ctrl.signal.aborted && !current.current.stale) current.current.accept()
      },
      (e) => {
        if (ctrl.signal.aborted || current.current.stale) return
        const message = e instanceof Error ? e.message.slice(0, 320) : 'The preview could not start.'
        report(message)
        current.current.failed(message)
      },
    )
    return () => ctrl.abort()
  }, [game, stale])
  function stop() {
    task.current?.abort()
    cancel()
  }
  return (
    <Modal
      title={stale ? 'Review the latest changes' : problem ? 'Startup check failed' : 'Checking startup'}
      close={stop}
    >
      <div className="ml-stack">
        {stale ? (
          <p role="alert">The project changed while testing. Review the new version before applying.</p>
        ) : problem ? (
          <>
            <p role="alert">{problem}</p>
            <p>The saved game and its tools are unchanged. Revise the draft or try the preview again.</p>
          </>
        ) : (
          <p role="status">Testing the first frames of {game.title} locally before saving…</p>
        )}
        <div className="ml-actions">
          <button type="button" className="ml-btn" onClick={stop}>
            {problem || stale ? 'Back to preview' : 'Cancel'}
          </button>
          {!!problem && !stale && fix && (
            <button
              type="button"
              className="ml-btn primary"
              onClick={() => {
                stop()
                fix(problem)
              }}
            >
              Prepare a fix with Codex
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
