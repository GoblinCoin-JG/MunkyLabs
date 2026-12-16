import { newQuickJSWASMModule } from 'quickjs-emscripten'
import singleFile from '@jitl/quickjs-singlefile-cjs-release-sync'

// The Worker never gives the game native functions or host objects. Both sides of
// frame() are serialized in their own realms. Do not use vm.dump on user objects:
// getters and toJSON must run inside the same interruption window as frame().
export function startSandbox() {
  const module = newQuickJSWASMModule(singleFile)
  type Context = ReturnType<Awaited<typeof module>['newContext']>
  let vm: Context | undefined
  let deadline = 0
  function evaluate(expr: string, label: string) {
    if (!vm) throw Error('This cartridge needs to restart.')
    deadline = performance.now() + (label === 'frame' ? 150 : 500)
    const result = vm.evalCode(expr, 'cartridge.js', { type: 'global' })
    if (result.error) {
      result.error.dispose()
      if (performance.now() >= deadline)
        throw Error('Cartridge time limit reached. Ask Codex to simplify the code.')
      throw Error(
        label === 'start'
          ? 'The cartridge did not initialize. Ask Codex to check its syntax.'
          : 'The cartridge could not render a frame. Ask Codex to check frame(i).',
      )
    }
    try {
      if (label === 'start') return ''
      if (vm.typeof(result.value) !== 'string') throw Error('Expected a frame object.')
      const json = vm.getString(result.value)
      if (json.length > 96 * 1024 || new TextEncoder().encode(json).byteLength > 96 * 1024)
        throw Error('Frame too large. Use fewer drawing commands.')
      return json
    } finally {
      result.value.dispose()
    }
  }
  self.onmessage = async ({ data }) => {
    try {
      if (typeof data.code === 'string') {
        if (data.code.length > 128000) throw Error('The cartridge exceeds 128,000 characters.')
        const lib = await module
        vm?.dispose()
        vm = lib.newContext()
        vm.runtime.setMemoryLimit(12 * 1024 * 1024)
        vm.runtime.setMaxStackSize(320 * 1024)
        vm.runtime.setInterruptHandler(() => performance.now() >= deadline)
        // A fixed seed makes the same action sequence comparable across
        // revisions. Normal play retains the engine's own source of randomness.
        if (data.testing === true)
          evaluate(
            'Math.random=(()=>{let n=280492129;return ()=>((n=Math.imul(1664525,n)+1013904223>>>0)/4294967296)})()',
            'start',
          )
        evaluate('"use strict";\n' + data.code + '\n;void 0', 'start')
      }
      const input = JSON.stringify(data.input)
      const json = evaluate('JSON.stringify(frame(' + input + '))', data.code ? 'first' : 'frame')
      self.postMessage({ json })
    } catch (error) {
      self.postMessage({ error: error instanceof Error ? error.message : 'The cartridge stopped unexpectedly.' })
    }
  }
}
