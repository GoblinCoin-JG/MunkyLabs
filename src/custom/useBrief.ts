import { useRef, useState } from 'react'

// An unfinished sentence belongs to this tab and this game or tool. Never
// automatically reattach files or reuse a reference from a previous request.
function read(key: string) {
  try {
    return sessionStorage.getItem(key)?.slice(0, 6000) || ''
  } catch {
    return ''
  }
}
export const briefKey = (projectId: string, target: string) =>
  'ml-unsent-v1/' + JSON.stringify([projectId, target])
export const buildTarget = (tool?: string, game?: string) => (tool ? 'tool/' + tool : 'game/' + (game || 'first'))
export function useBrief(projectId: string, target: string, initial: string | undefined, fallback: string) {
  const key = briefKey(projectId, target)
  const [previous, remember] = useState(() => read(key))
  const [text, write] = useState(initial || previous || fallback)
  const stored = useRef(previous)
  const [warning, warn] = useState(false)
  function store(value: string) {
    if (stored.current === value) return
    try {
      if (value.trim()) sessionStorage.setItem(key, value)
      else sessionStorage.removeItem(key)
      stored.current = value
      warn(false)
    } catch {
      warn(true)
    }
  }
  function edit(text: string) {
    write(text)
    remember('')
    store(text)
  }
  function replace(value: string) {
    // Leave the prior text recoverable until the newly prepared message is edited.
    if (stored.current && stored.current !== value) remember(stored.current)
    write(value)
  }
  function submitted() {
    remember('')
    store('')
  }
  return { text, write, previous, warning, edit, submitted, replace }
}
