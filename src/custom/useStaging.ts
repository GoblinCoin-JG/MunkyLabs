import { createStore, del, get, keys, set } from 'idb-keyval'
import { useEffect, useMemo, useState } from 'react'
import { uid } from '../model'
import type { Cartridge } from '../engine/cartridge/guide'
import {
  selectionTime as stamp,
  includesSelection,
  mediaVersion,
  readStaging,
  retention,
  type Staging,
  type Selection,
} from './staging'

let store: ReturnType<typeof createStore> | undefined
function db() {
  return (store ??= createStore('ml-staged-v1', 'selections'))
}
// Expire large abandoned records without first pulling their bytes into JS.
export async function expireStaging() {
  try {
    const cutoff = Date.now() - retention
    const space = db()
    for (const id of await keys(space)) {
      if (typeof id === 'string' && stamp(id) < cutoff) await del(id, space)
    }
  } catch {}
}
const writes = new Map<string, Promise<void>>()
function pointer(key: string) {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}
function release(id: string) {
  if (!stamp(id)) return
  void (async () => {
    try {
      await writes.get(id)
      await del(id, db())
    } catch {}
  })()
}
export function useStaging(key: string, source: Cartridge | undefined) {
  const [saved, remember] = useState<Staging>()
  const [state, mark] = useState<'saving' | 'stored' | 'failed'>()
  const [reading, load] = useState(true)
  const version = useMemo(() => saved && mediaVersion(source), [saved, source])
  const stale = !!saved && saved.source !== version
  const current = useMemo(
    () => !!source && !!saved && stale && includesSelection(source, saved),
    [saved, source, stale],
  )
  useEffect(() => {
    let open = true
    const token = pointer(key)
    if (!token) {
      load(false)
      return
    }
    const current = () => open && token === pointer(key)
    void (async () => {
      try {
        if (stamp(token) < Date.now() - retention) {
          if (current()) discard()
          return
        }
        await writes.get(token)
        const selection = readStaging(await get(token, db()), key)
        if (!current()) return
        if (!selection) {
          discard()
          return
        }
        remember(selection)
        mark('stored')
      } catch {
        if (current()) mark('failed')
      } finally {
        if (open) load(false)
      }
    })()
    return () => {
      open = false
    }
  }, [key])
  function discard() {
    const id = pointer(key)
    try {
      sessionStorage.removeItem(key)
    } catch {}
    if (id) release(id)
    remember(undefined)
    mark(undefined)
    load(false)
  }
  function keep({ assets, media }: Selection) {
    if (!assets && !media) return discard()
    const record: Staging = { target: key, source: mediaVersion(source), assets, media }
    const old = pointer(key)
    const token = Date.now() + '/' + uid()
    remember(record)
    load(false)
    mark('saving')
    try {
      sessionStorage.setItem(key, token)
      // Only explicit game artwork and media go into IndexedDB. A reference
      // attachment for Codex is intentionally outside this type and store.
      const write = set(token, record, db())
      writes.set(token, write)
      void write
        .then(
          () => {
            if (old) release(old)
            if (pointer(key) === token) mark('stored')
          },
          () => {
            if (pointer(key) !== token) return
            try {
              if (old) sessionStorage.setItem(key, old)
              else sessionStorage.removeItem(key)
            } catch {}
            mark('failed')
          },
        )
        .finally(() => writes.delete(token))
    } catch {
      if (pointer(key) === token)
        try {
          if (old) sessionStorage.setItem(key, old)
          else sessionStorage.removeItem(key)
        } catch {}
      mark('failed')
    }
  }
  function applied(item: Cartridge) {
    if (saved && includesSelection(item, saved)) discard()
  }
  return { saved, state, stale, keep, discard, reading, applied, current }
}
