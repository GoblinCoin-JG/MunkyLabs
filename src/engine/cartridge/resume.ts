// Wait for a fresh game to demonstrate that it understands the save before
// handing it the live canvas. A bad file must not end the current run.
export function resumeWorker(url: string, code: string, input: object, signal: AbortSignal, testing = false) {
  signal.throwIfAborted()
  const worker = new Worker(url, { name: 'MunkyLabs resume' })
  return new Promise<{ worker: Worker; json: string }>((resolve, reject) => {
    const timeout = window.setTimeout(() => fail('The game took too long to load progress.'), 12000)
    const abort = () => fail('Stopped loading progress.')
    function clear() {
      window.clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
      worker.onerror = null
      worker.onmessage = null
    }
    function fail(message: string) {
      clear()
      worker.terminate()
      reject(Error(message))
    }
    signal.addEventListener('abort', abort, { once: true })
    worker.onerror = (e) => {
      e.preventDefault()
      fail('This game could not load progress.')
    }
    worker.onmessage = ({ data }) => {
      if (data?.error || typeof data?.json !== 'string')
        return fail('This game could not restore the checkpoint. Your current run is unchanged.')
      clear()
      resolve({ worker, json: data.json })
    }
    try {
      worker.postMessage({ code, input, testing })
    } catch {
      fail('Invalid saved game data.')
    }
  })
}
