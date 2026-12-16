import { progressMenu } from './progressMenu'
import { openPlayer, actionLabel } from '../openPlayer'
import { mountCartridge } from './controller'
import { startSandbox } from './sandbox'
import type { Cartridge, CartridgeScene } from './guide'
import { view } from './scene'

if (typeof document === 'undefined') startSandbox()

// Keep exported diagnostics useful for camera playtests without dumping
// hundreds of background solids, full source files, or unrelated project data.
function describeScene(scene: CartridgeScene) {
  const { camera, objects } = scene
  const { forward, right, up, focal } = view(camera)
  const visible = objects.flatMap(({ id, shape, position }) => {
    const v = position.map((n, i) => n - camera.eye[i])
    const component = (axis: number[]) => v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2]
    const z = component(forward)
    if (z < 0.05) return []
    const x = Math.round(480 + (270 * focal * component(right)) / z)
    const y = Math.round(270 - (270 * focal * component(up)) / z)
    if (x < 0 || x >= 960 || y < 0 || y >= 540) return []
    return [{ id, shape, position, screen: [x, y], rank: z + (id.startsWith(shape + '-') ? 4096 : 0) }]
  })
  return {
    camera,
    entities: visible
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 32)
      .map(({ rank, ...object }) => object),
    objectCount: objects.length,
  }
}

export function start(data: Cartridge & { kind?: 'tool' | 'game' }) {
  return openPlayer(() => play(data))
}
async function play(data: Cartridge & { kind?: 'tool' | 'game' }) {
  const canvas = document.querySelector('canvas')!
  const hint = document.getElementById('hint')!,
    title = document.getElementById('title')!
  const score = document.getElementById('score')!
  const pause = document.getElementById('pause')!
  const progress = document.getElementById('progress')
  const image = document.getElementById('image')!
  let paused = false
  const compiler = document.getElementById('runtime')!.textContent!
  const url = URL.createObjectURL(new Blob([compiler], { type: 'application/javascript' }))
  const failure = (e: Error) => {
    hint.textContent = e.message
  }
  title.textContent = data.title
  try {
    const controller = await mountCartridge(
      canvas,
      data,
      (s) => {
        hint.textContent = s.hint
        score.textContent =
          data.kind === 'tool' ? '' : (s.won ? 'Complete · ' : '') + s.score + (s.goal ? ' / ' + s.goal : '')
        pause.hidden = s.won
        if (progress) progress.hidden = data.kind === 'tool' || !s.progress
      },
      failure,
      url,
    )
    const controls = Object.fromEntries(data.controls.map((c) => [c.key, c.value]))
    Object.assign(window, {
      advanceTime: controller.advanceTime,
      render_game_to_text() {
        const scene = controller.scene?.()
        const areas = controller.targets?.()
        return JSON.stringify(
          {
            title: data.title,
            ...controller.snapshot(),
            paused,
            controls,
            coordinates:
              'Screen 960x540, top left origin, right +x, down +y. World uses +Y up and +Z toward viewer.',
            ...(scene && describeScene(scene)),
            ...(areas?.length ? { targets: areas } : {}),
          },
          (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v),
        )
      },
    })
    const sound = document.getElementById('audio') as HTMLButtonElement | null
    if (sound)
      sound.onclick = async () => {
        sound.disabled = true
        try {
          const enabled = await controller.enableAudio(sound.getAttribute('aria-pressed') !== 'true')
          sound.textContent = enabled ? 'Sound on' : 'Sound off'
          sound.setAttribute('aria-pressed', String(enabled))
          canvas.focus()
        } catch {
          failure(Error('Audio unavailable. You can keep playing with sound off.'))
        } finally {
          sound.disabled = false
        }
      }
    window.addEventListener('pagehide', (e) => {
      if (!e.persisted) {
        controller.destroy()
        URL.revokeObjectURL(url)
      }
    })
    function setPaused(value: boolean) {
      paused = value
      controller.pause(paused)
      pause.textContent = paused ? 'Resume' : 'Pause'
      canvas.focus()
    }
    pause.onclick = () => setPaused(!paused)
    if (progress)
      progress.onclick = () => {
        const stay = paused
        setPaused(true)
        progressMenu(
          controller,
          (restored) => setPaused(!restored && stay),
          document.getElementById('player')?.dataset.score !== 'false',
        )
      }
    document.getElementById('reset')!.onclick = () => {
      controller.reset()
      setPaused(false)
    }
    if (data.kind === 'tool') {
      image.hidden = false
      image.onclick = () => {
        const link = document.createElement('a')
        link.href = canvas.toDataURL('image/png')
        link.download = (data.title.trim().replace(/[^a-z0-9_.-]+/gi, '-') || 'Frame') + '.png'
        link.click()
      }
    }
    canvas.focus()
    if (data.controls.length) {
      const settings = document.querySelector('details')!
      settings.hidden = false
      settings.open = data.kind === 'tool'
      for (const control of data.controls) {
        const label = document.createElement('label')
        const value = document.createElement('output')
        const slider = document.createElement('input')
        slider.type = 'range'
        slider.min = String(control.min)
        slider.max = String(control.max)
        slider.step = String(control.step)
        slider.value = String(control.value)
        value.textContent = slider.value
        slider.oninput = () => {
          controls[control.key] = Number(slider.value)
          controller.configure({ [control.key]: Number(slider.value) })
          value.textContent = slider.value
        }
        label.append(control.label, slider, value)
        settings.append(label)
      }
    }
    if (data.kind === 'tool') return
    for (const [i, key] of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].entries()) {
      const button = document.createElement('button')
      button.textContent = ['←', '→', '↑', '↓', actionLabel('Space')][i]
      button.setAttribute('aria-label', key === 'Space' ? actionLabel('Space') : key.slice(5))
      button.onpointerdown = (e) => {
        e.preventDefault()
        button.setPointerCapture(e.pointerId)
        controller.input(key, true)
      }
      button.onlostpointercapture = () => controller.input(key, false)
      document.querySelector('nav')!.appendChild(button)
    }
  } catch (error) {
    failure(error as Error)
    URL.revokeObjectURL(url)
  }
}
