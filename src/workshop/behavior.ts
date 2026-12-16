import { uid } from '../model.ts'
import { transitions, type BehaviorState } from '../engine/cartridge/behavior.ts'

export function createState(rows: BehaviorState[], from: BehaviorState, copy: boolean) {
  const id = 'state' + uid().slice(0, 12)
  const label = copy ? from.label.slice(0, 54) + ' copy' : 'State ' + (rows.length + 1)
  const blank = { seconds: 0, after: '', event: '', next: '', alternate: '', other: '' }
  const relink = (k: string) => (k === from.id ? id : k)
  const links = copy ? { after: relink(from.after), next: relink(from.next), other: relink(from.other) } : blank
  return {
    ...from,
    ...links,
    id,
    label,
    color: copy ? from.color : ['#637ac3', '#c7803a', '#4d9676', '#9974ba', '#348b9c'][rows.length % 5],
  }
}
export function removeState(rows: BehaviorState[], id: string, replacement: string) {
  if (
    rows.length < 2 ||
    !rows.some((r) => r.id === id) ||
    replacement === id ||
    (replacement && !rows.some((r) => r.id === replacement))
  )
    throw Error('Choose another state.')
  return rows
    .filter((r) => r.id !== id)
    .map((row) => {
      const next = { ...row }
      if (row.after === id) {
        next.after = replacement
        if (!replacement) next.seconds = 0
      }
      if (row.next === id) {
        next.next = replacement
        if (!replacement) next.event = ''
      }
      if (row.other === id) {
        next.other = replacement
        if (!replacement) next.alternate = ''
      }
      return next
    })
}
export function neighbors(rows: BehaviorState[], id: string) {
  const links = rows.flatMap((row) => transitions(row).map((t) => ({ ...t, from: row.id })))
  return {
    incoming: links.filter((l) => l.to === id && l.from !== id),
    outgoing: links.filter((l) => l.from === id),
  }
}
