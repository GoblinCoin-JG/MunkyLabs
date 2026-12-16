import { createStore } from 'idb-keyval'
import { joinStorage, storageIndex, storageParts } from './browserPool'

// Use the original keyval store and key. Only our array keys name parts,
// so ordinary string keys for settings and tool drafts cannot collide.
const store = createStore('keyval-store', 'keyval')
const partKey = (key: string, index: number) => ['ml-browser-pool-v1', key, index]
type Access<T> = { replace: T | undefined } | { change: (before: T | undefined) => T | undefined }

function transact<T>(key: string, write?: Access<T>) {
  return store(
    write ? 'readwrite' : 'readonly',
    (object) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = object.transaction
        let answer: T | undefined
        let failure: unknown
        tx.oncomplete = () => resolve(answer)
        tx.onabort = () => reject(failure || tx.error || Error('Browser storage is unavailable.'))
        function stop(error: unknown) {
          failure = error
          tx.abort()
        }
        function commit(current: T | undefined, count: number) {
          try {
            if (!write) {
              answer = current
              return
            }
            answer = 'replace' in write ? write.replace : write.change(current)
            const next = answer === undefined ? undefined : storageParts(answer)
            const parts = next?.parts || []
            parts.forEach((part, i) => object.put(part, partKey(key, i)))
            for (let i = parts.length; i < count; i++) object.delete(partKey(key, i))
            if (next) object.put(next.header, key)
            else object.delete(key)
          } catch (error) {
            stop(error)
          }
        }
        const request = object.get(key)
        request.onsuccess = () => {
          try {
            const index = storageIndex(request.result)
            if (!index || (write && 'replace' in write)) {
              commit(index ? undefined : request.result, index?.parts || 0)
              return
            }
            const parts = new Array<unknown>(index.parts)
            let remaining = index.parts
            for (let i = 0; i < index.parts; i++) {
              const section = object.get(partKey(key, i))
              section.onsuccess = () => {
                parts[i] = section.result
                if (--remaining) return
                try {
                  commit(joinStorage<T>(index, parts), index.parts)
                } catch (error) {
                  stop(error)
                }
              }
            }
          } catch (error) {
            stop(error)
          }
        }
      }),
  )
}

export const readBrowser = <T>(key: string) => transact<T>(key)
export const writeBrowser = <T>(key: string, value: T) => transact<T>(key, { replace: value })
export const removeBrowser = (key: string) => transact(key, { replace: undefined })
export const updateBrowser = <T>(key: string, change: (stored: T | undefined) => T | undefined) =>
  transact<T>(key, { change })
