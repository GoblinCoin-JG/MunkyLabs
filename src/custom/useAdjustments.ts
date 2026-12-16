import { useEffect, useMemo, useState } from 'react'
import type { GameSystem } from '../engine/cartridge/systems'
import type { Build } from '../workshop/systems'
import { adjustmentKey, changedValues, readAdjustments, type Adjustments } from './adjustments'

const empty: Adjustments = { controls: {} }
type Local = Adjustments & { key: string }

// Unapplied changes stay in this tab. In particular, Playtest always opens
// the saved values first, even if the creator has been tuning a preview.
export function useAdjustments(project: string, source: Build | undefined, preview: boolean) {
  const key = useMemo(() => (source ? adjustmentKey(project, source, preview) : ''), [project, source, preview])
  const previous = useMemo(() => {
    if (!source || !key) return
    try {
      const data = sessionStorage.getItem(key)
      if (data) return readAdjustments(source, data, preview)
    } catch {}
  }, [key, source, preview])
  const [current, update] = useState<Local>()
  const [warning, warn] = useState('')
  const local = current?.key === key ? current : undefined
  const restore = local ? undefined : previous
  useEffect(() => {
    if (!key || !local) return
    try {
      const { controls, proposal } = local
      if (!Object.keys(controls).length && !proposal) sessionStorage.removeItem(key)
      else
        sessionStorage.setItem(
          key,
          JSON.stringify({
            controls,
            value: proposal?.value,
            extras: local.extras?.map(({ key, value }) => ({ key, value })),
          }),
        )
      warn('')
    } catch {
      warn(key)
    }
  }, [key, local])
  function change(patch: Partial<Adjustments>) {
    update((old) => ({ ...(old?.key === key ? old : empty), ...patch, key }))
  }
  function adjust(controls: Record<string, number>) {
    const edits: Record<string, number> = {}
    for (const c of source?.controls || []) {
      if (Object.hasOwn(controls, c.key) && controls[c.key] !== c.value) edits[c.key] = controls[c.key]
    }
    change({ controls: edits })
  }
  function propose(proposal?: GameSystem, extras: GameSystem[] = []) {
    if (!source?.editor || preview) return
    change(proposal ? changedValues(source.editor, proposal, extras) : { proposal: undefined, extras: undefined })
  }
  function clear() {
    // Apply or Discard may unmount the editor before the next effect runs.
    if (key)
      try {
        sessionStorage.removeItem(key)
      } catch {
        warn(key)
      }
    update({ ...empty, key })
  }
  return {
    changes: local?.controls || empty.controls,
    candidate: local?.proposal,
    extras: local?.extras,
    adjust,
    propose,
    clear,
    waiting: restore,
    resume: () => {
      if (restore) change(restore)
    },
    temporary: !!key && warning === key,
  }
}
